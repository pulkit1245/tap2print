package com.pulkit.tap2print.retention;

import com.pulkit.tap2print.MongoTestBase;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.JobDocument;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.storage.InMemoryStorageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class CleanupConcurrencyTest extends MongoTestBase {

    @Autowired
    private RetentionService retentionService;

    @Autowired
    private PrintingJobRepository jobRepository;

    @Autowired
    private CleanupTaskRepository cleanupTaskRepository;

    @Autowired
    private InMemoryStorageService storage;

    @Test
    void twoWorkersNeverTakeTheSameCleanupTask() throws Exception {
        storage.clear();
        storage.resetDeleteTracking();

        Instant now = Instant.now(clock);
        String jobId = UUID.randomUUID().toString();
        String objectKey = "shops/shop-cleanup/jobs/" + jobId + "/object.bin";
        storage.put(objectKey, "PDF".getBytes(), "application/pdf");

        PrintingJob job = PrintingJob.builder()
                .id(jobId)
                .shopId("shop-cleanup")
                .status(JobStatus.QUEUED)
                .createdAt(now.minus(Duration.ofHours(2)))
                .updatedAt(now.minus(Duration.ofHours(2)))
                .expiresAt(now.minus(Duration.ofHours(1)))
                .source(com.pulkit.tap2print.printing.JobSource.CUSTOMER_QR)
                .document(JobDocument.builder()
                        .filenameSanitized("x.pdf")
                        .contentType("application/pdf")
                        .sizeBytes(3)
                        .pageCount(1)
                        .objectKey(objectKey)
                        .cloudStatus(CloudStatus.UPLOADED)
                        .build())
                .version(0L)
                .build();
        mongoTemplate.insert(job);

        CleanupTask task = CleanupTask.builder()
                .id("JOB:" + jobId)
                .resourceType(CleanupResourceType.JOB)
                .resourceId(jobId)
                .objectKey(objectKey)
                .dueAt(now.minusSeconds(1))
                .attempts(0)
                .status(CleanupTaskStatus.PENDING)
                .createdAt(now.minusSeconds(1))
                .updatedAt(now.minusSeconds(1))
                .build();
        mongoTemplate.insert(task);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Future<Boolean> first = pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                return retentionService.processNext();
            });
            Future<Boolean> second = pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                return retentionService.processNext();
            });

            ready.await(10, TimeUnit.SECONDS);
            start.countDown();

            boolean firstClaimed = first.get(30, TimeUnit.SECONDS);
            boolean secondClaimed = second.get(30, TimeUnit.SECONDS);

            assertThat(firstClaimed ^ secondClaimed).isTrue();
        } finally {
            pool.shutdownNow();
        }

        assertThat(storage.deleteCount()).isEqualTo(1);
        assertThat(storage.contains(objectKey)).isFalse();

        PrintingJob cleaned = jobRepository.findById(jobId).orElseThrow();
        assertThat(cleaned.getStatus()).isEqualTo(JobStatus.EXPIRED);
        assertThat(cleaned.getDocument().getCloudStatus()).isEqualTo(CloudStatus.DELETED);
        assertThat(cleaned.getDocument().getDeletedAt()).isNotNull();

        List<CleanupTask> tasks = cleanupTaskRepository
                .findByResourceTypeAndResourceId(CleanupResourceType.JOB, jobId);
        assertThat(tasks).hasSize(1);
        assertThat(tasks.get(0).getStatus()).isEqualTo(CleanupTaskStatus.DONE);
        assertThat(tasks.get(0).getAttempts()).isEqualTo(1);
    }
}
