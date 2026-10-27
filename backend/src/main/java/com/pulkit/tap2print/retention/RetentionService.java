package com.pulkit.tap2print.retention;

import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.JobDocument;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.storage.StorageService;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class RetentionService {

    private static final Logger log = LoggerFactory.getLogger(RetentionService.class);

    private final PrintingJobRepository jobRepository;
    private final CleanupTaskRepository cleanupTaskRepository;
    private final RetentionTxService retentionTxService;
    private final StorageService storageService;
    private final MongoTemplate mongoTemplate;
    private final Clock clock;

    @Value("${app.retention.max-attempts:10}")
    private int maxAttempts;

    @Value("${app.retention.lock-minutes:2}")
    private long lockMinutes;

    @Value("${app.retention.backoff-base-seconds:60}")
    private long backoffBaseSeconds;

    @Value("${app.retention.backoff-max-seconds:3600}")
    private long backoffMaxSeconds;

    @Value("${app.retention.batch-size:200}")
    private int batchSize;

    @Value("${app.retention.stuck-upload-minutes:60}")
    private long stuckUploadMinutes;

    @Scheduled(fixedDelayString = "${app.retention.cleanup-interval-ms:60000}")
    public void scheduledSweep() {
        sweep();
    }

    public void sweep() {
        Instant now = Instant.now(clock);
        try {
            enqueueExpiredJobs(now);
            enqueueStuckUploads(now);
        } catch (RuntimeException e) {
            log.error("Retention enqueue failed: {}", e.getClass().getSimpleName());
        }

        int processed = 0;
        while (processed < Math.max(batchSize, 1) && processNext()) {
            processed++;
        }
    }

    /**
     * Claims at most one due task with a conditional find-and-modify lock, then processes it.
     *
     * @return true when a task was claimed, false when nothing is due.
     */
    public boolean processNext() {
        Instant now = Instant.now(clock);
        Criteria criteria = new Criteria().andOperator(
                Criteria.where("status").is(CleanupTaskStatus.PENDING),
                Criteria.where("dueAt").lte(now),
                new Criteria().orOperator(
                        Criteria.where("lockedUntil").is(null),
                        Criteria.where("lockedUntil").lte(now)));
        CleanupTask task = mongoTemplate.findAndModify(
                Query.query(criteria)
                        .with(Sort.by(Sort.Direction.ASC, "dueAt"))
                        .limit(1),
                new Update()
                        .set("lockedUntil", now.plus(lockMinutes, ChronoUnit.MINUTES))
                        .set("updatedAt", now)
                        .inc("attempts", 1),
                FindAndModifyOptions.options().returnNew(true),
                CleanupTask.class);
        if (task == null) {
            return false;
        }
        try {
            processClaimed(task, now);
        } catch (DeferredCleanup deferred) {
            retentionTxService.defer(task.getId(), deferred.dueAt, now);
        } catch (IllegalStateException e) {
            if ("JOB_PRINTING_WITH_VALID_LEASE".equals(e.getMessage())) {
                retentionTxService.defer(task.getId(), now.plus(1, ChronoUnit.MINUTES), now);
            } else {
                fail(task, now, e);
            }
        } catch (RuntimeException e) {
            fail(task, now, e);
        }
        return true;
    }

    private void enqueueExpiredJobs(Instant now) {
        List<PrintingJob> jobs = mongoTemplate.find(
                Query.query(Criteria.where("expiresAt").lte(now)
                                .and("document.cloudStatus").ne(CloudStatus.DELETED))
                        .limit(Math.max(batchSize, 1)),
                PrintingJob.class);
        for (PrintingJob job : jobs) {
            enqueue(job, now);
        }
    }

    private void enqueueStuckUploads(Instant now) {
        Instant cutoff = now.minus(stuckUploadMinutes, ChronoUnit.MINUTES);
        List<PrintingJob> jobs = mongoTemplate.find(
                Query.query(new Criteria().andOperator(
                                Criteria.where("status").in(JobStatus.CREATED, JobStatus.UPLOADING),
                                Criteria.where("createdAt").lte(cutoff),
                                Criteria.where("document.cloudStatus").ne(CloudStatus.DELETED)))
                        .limit(Math.max(batchSize, 1)),
                PrintingJob.class);
        for (PrintingJob job : jobs) {
            enqueue(job, now);
        }
    }

    private void enqueue(PrintingJob job, Instant now) {
        JobDocument document = job.getDocument();
        CleanupTask task = CleanupTask.builder()
                .id("JOB:" + job.getId())
                .resourceType(CleanupResourceType.JOB)
                .resourceId(job.getId())
                .objectKey(document == null ? null : document.getObjectKey())
                .dueAt(now)
                .attempts(0)
                .status(CleanupTaskStatus.PENDING)
                .createdAt(now)
                .updatedAt(now)
                .build();
        try {
            cleanupTaskRepository.insert(task);
        } catch (DuplicateKeyException ignored) {
            // A task already exists for this job; exactly one cleanup task per resource.
        }
    }

    private void processClaimed(CleanupTask task, Instant now) {
        PrintingJob job = jobRepository.findById(task.getResourceId()).orElse(null);
        if (job == null) {
            retentionTxService.complete(task.getId(), task.getResourceId(), now);
            return;
        }
        if (isPrintingWithValidLease(job, now)) {
            throw new DeferredCleanup(job.getClaim().getLeaseExpiresAt().plusSeconds(1));
        }

        JobDocument document = job.getDocument();
        boolean alreadyDeleted = document != null
                && (document.getCloudStatus() == CloudStatus.DELETED
                || document.getDeletedAt() != null);
        if (!alreadyDeleted) {
            Set<String> keys = new LinkedHashSet<>();
            if (task.getObjectKey() != null) {
                keys.add(task.getObjectKey());
            }
            if (document != null && document.getObjectKey() != null) {
                keys.add(document.getObjectKey());
            }
            for (String key : keys) {
                try {
                    storageService.delete(key);
                } catch (RuntimeException e) {
                    throw new ObjectDeletionException(e);
                }
            }
        }

        retentionTxService.complete(task.getId(), task.getResourceId(), now);
    }

    private void fail(CleanupTask task, Instant now, RuntimeException error) {
        String lastError = safeError(error);
        if (task.getAttempts() >= maxAttempts) {
            retentionTxService.fail(task.getId(), lastError, null,
                    CleanupTaskStatus.FAILED, now);
            log.error("Cleanup task {} for job {} failed permanently after {} attempts: {}",
                    task.getId(), task.getResourceId(), task.getAttempts(), lastError);
            return;
        }
        Instant dueAt = now.plusSeconds(backoffSeconds(task.getAttempts()));
        retentionTxService.fail(task.getId(), lastError, dueAt,
                CleanupTaskStatus.PENDING, now);
        log.warn("Cleanup task {} for job {} failed, retrying at {}: {}",
                task.getId(), task.getResourceId(), dueAt, lastError);
    }

    private long backoffSeconds(int attempts) {
        int exponent = Math.min(Math.max(attempts - 1, 0), 20);
        long delay = backoffBaseSeconds * (1L << exponent);
        return Math.min(Math.max(delay, 1), Math.max(backoffMaxSeconds, 1));
    }

    private String safeError(RuntimeException error) {
        Throwable current = error;
        while (current.getCause() != null) {
            current = current.getCause();
        }
        return current.getClass().getSimpleName();
    }

    private boolean isPrintingWithValidLease(PrintingJob job, Instant now) {
        return job.getStatus() == JobStatus.PRINTING
                && job.getClaim() != null
                && job.getClaim().getLeaseExpiresAt() != null
                && job.getClaim().getLeaseExpiresAt().isAfter(now);
    }

    private static final class DeferredCleanup extends RuntimeException {

        private final Instant dueAt;

        private DeferredCleanup(Instant dueAt) {
            super("Cleanup deferred");
            this.dueAt = dueAt;
        }
    }

    private static final class ObjectDeletionException extends RuntimeException {

        private ObjectDeletionException(RuntimeException cause) {
            super(cause);
        }
    }
}
