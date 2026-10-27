package com.pulkit.tap2print.retention;

import com.pulkit.tap2print.events.ShopEventService;
import com.pulkit.tap2print.events.ShopEventType;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.JobStatusEvent;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
@RequiredArgsConstructor
public class RetentionTxService {

    private final PrintingJobRepository jobRepository;
    private final MongoTemplate mongoTemplate;
    private final ShopEventService shopEventService;

    @Transactional
    public void complete(String taskId, String jobId, Instant now) {
        PrintingJob job = jobRepository.findById(jobId).orElse(null);
        if (job != null) {
            if (isPrintingWithValidLease(job, now)) {
                throw new IllegalStateException("JOB_PRINTING_WITH_VALID_LEASE");
            }
            Instant deletedAt = job.getDocument() != null
                    && job.getDocument().getDeletedAt() != null
                    ? job.getDocument().getDeletedAt() : now;
            JobStatus target = targetStatus(job, now);
            Update update = new Update()
                    .set("document.cloudStatus", CloudStatus.DELETED)
                    .set("document.deletedAt", deletedAt)
                    .set("updatedAt", now)
                    .inc("version", 1);
            if (target != null) {
                update.set("status", target)
                        .push("timeline", new JobStatusEvent(target, now));
                if (target == JobStatus.EXPIRED) {
                    update.unset("claim");
                }
            }
            PrintingJob updated = mongoTemplate.findAndModify(
                    Query.query(Criteria.where("_id").is(jobId)),
                    update,
                    FindAndModifyOptions.options().returnNew(true),
                    PrintingJob.class);
            if (updated != null && target != null && job.getStatus() != target) {
                ShopEventType type = target == JobStatus.EXPIRED
                        ? ShopEventType.JOB_EXPIRED : ShopEventType.JOB_FAILED;
                shopEventService.record(updated.getShopId(), type, updated.getId());
            }
        }

        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(taskId).and("status")
                        .is(CleanupTaskStatus.PENDING)),
                new Update()
                        .set("status", CleanupTaskStatus.DONE)
                        .set("lockedUntil", null)
                        .set("lastError", null)
                        .set("updatedAt", now),
                CleanupTask.class);
    }

    @Transactional
    public void defer(String taskId, Instant dueAt, Instant now) {
        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(taskId)
                        .and("status").is(CleanupTaskStatus.PENDING)),
                new Update()
                        .set("lockedUntil", null)
                        .set("dueAt", dueAt)
                        .inc("attempts", -1)
                        .set("updatedAt", now),
                CleanupTask.class);
    }

    @Transactional
    public void fail(String taskId, String lastError, Instant dueAt,
                     CleanupTaskStatus status, Instant now) {
        Update update = new Update()
                .set("lastError", lastError)
                .set("lockedUntil", null)
                .set("updatedAt", now);
        if (status == CleanupTaskStatus.FAILED) {
            update.set("status", CleanupTaskStatus.FAILED);
        } else {
            update.set("dueAt", dueAt);
        }
        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(taskId)
                        .and("status").is(CleanupTaskStatus.PENDING)),
                update,
                CleanupTask.class);
    }

    private JobStatus targetStatus(PrintingJob job, Instant now) {
        if (job.getExpiresAt() != null && !job.getExpiresAt().isAfter(now)
                && job.getStatus() != JobStatus.EXPIRED) {
            return JobStatus.EXPIRED;
        }
        if (job.getStatus() == JobStatus.CREATED || job.getStatus() == JobStatus.UPLOADING) {
            return JobStatus.UPLOAD_FAILED;
        }
        return null;
    }

    private boolean isPrintingWithValidLease(PrintingJob job, Instant now) {
        return job.getStatus() == JobStatus.PRINTING
                && job.getClaim() != null
                && job.getClaim().getLeaseExpiresAt() != null
                && job.getClaim().getLeaseExpiresAt().isAfter(now);
    }
}
