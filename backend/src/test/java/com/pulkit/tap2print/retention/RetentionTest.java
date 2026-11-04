package com.pulkit.tap2print.retention;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.auth.dto.LoginRequest;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.publicapi.PublicFlowTestBase;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class RetentionTest extends PublicFlowTestBase {

    @Autowired
    private RetentionService retentionService;

    @Autowired
    private CleanupTaskRepository cleanupTaskRepository;

    @Test
    void expiredJobIsBlockedUntilCleanupRunsThenObjectAndDocumentAreDeleted() throws Exception {
        AuthResponse owner = registerUser("retention1@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Retention Shop");
        var completed = completeUpload(owner, shop.id(), 1);
        String objectKey = job(completed.jobId()).getDocument().getObjectKey();
        assertThat(storage.contains(objectKey)).isTrue();

        ((MutableClock) clock).advance(Duration.ofHours(25));

        PrintingJob beforeCleanup = job(completed.jobId());
        assertThat(beforeCleanup.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(beforeCleanup.getDocument().getDeletedAt()).isNull();
        assertThat(storage.contains(objectKey)).isTrue();

        retentionService.sweep();

        PrintingJob after = job(completed.jobId());
        assertThat(after.getStatus()).isEqualTo(JobStatus.EXPIRED);
        assertThat(after.getDocument().getCloudStatus()).isEqualTo(CloudStatus.DELETED);
        assertThat(after.getDocument().getDeletedAt()).isNotNull();
        assertThat(storage.contains(objectKey)).isFalse();

        AuthResponse fresh = login(owner.user().email());
        PrintingJobResponse response = getJob(fresh, completed.jobId());
        assertThat(response.documentDeletedAt()).isEqualTo(after.getDocument().getDeletedAt());

        List<CleanupTask> tasks = cleanupTaskRepository.findByResourceTypeAndResourceId(
                CleanupResourceType.JOB, completed.jobId());
        assertThat(tasks).hasSize(1);
        assertThat(tasks.get(0).getStatus()).isEqualTo(CleanupTaskStatus.DONE);
        assertThat(tasks.get(0).getAttempts()).isEqualTo(1);
    }

    @Test
    void jobPrintingUnderValidLeaseIsNotExpiredOrDeletedUntilLeaseEnds() throws Exception {
        AuthResponse owner = registerUser("retention2@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Lease Retention Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Retention Device");
        var completed = completeUpload(owner, shop.id(), 1);
        claim(owner, completed.jobId(), device.id());
        String objectKey = job(completed.jobId()).getDocument().getObjectKey();

        Instant now = Instant.now(clock);
        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(completed.jobId())),
                new Update().set("expiresAt", now.minusSeconds(1)),
                PrintingJob.class);

        retentionService.sweep();

        PrintingJob deferred = job(completed.jobId());
        assertThat(deferred.getStatus()).isEqualTo(JobStatus.PRINTING);
        assertThat(deferred.getDocument().getDeletedAt()).isNull();
        assertThat(storage.contains(objectKey)).isTrue();

        List<CleanupTask> tasks = cleanupTaskRepository.findByResourceTypeAndResourceId(
                CleanupResourceType.JOB, completed.jobId());
        assertThat(tasks).hasSize(1);
        assertThat(tasks.get(0).getStatus()).isEqualTo(CleanupTaskStatus.PENDING);
        assertThat(tasks.get(0).getAttempts()).isZero();
        assertThat(tasks.get(0).getDueAt()).isAfter(now);

        ((MutableClock) clock).advance(Duration.ofMinutes(6));
        retentionService.sweep();

        PrintingJob expired = job(completed.jobId());
        assertThat(expired.getStatus()).isEqualTo(JobStatus.EXPIRED);
        assertThat(expired.getDocument().getCloudStatus()).isEqualTo(CloudStatus.DELETED);
        assertThat(storage.contains(objectKey)).isFalse();
    }

    @Test
    void failedDeletionIsRetriedWithExponentialBackoff() throws Exception {
        AuthResponse owner = registerUser("retention3@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Backoff Shop");
        var completed = completeUpload(owner, shop.id(), 1);
        String objectKey = job(completed.jobId()).getDocument().getObjectKey();

        ((MutableClock) clock).advance(Duration.ofHours(25));
        storage.resetDeleteTracking();
        storage.failNextDeletes(1);

        retentionService.sweep();

        PrintingJob jobAfterFailure = job(completed.jobId());
        assertThat(jobAfterFailure.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(jobAfterFailure.getDocument().getDeletedAt()).isNull();
        assertThat(storage.contains(objectKey)).isTrue();

        List<CleanupTask> tasks = cleanupTaskRepository.findByResourceTypeAndResourceId(
                CleanupResourceType.JOB, completed.jobId());
        assertThat(tasks).hasSize(1);
        CleanupTask failed = tasks.get(0);
        assertThat(failed.getStatus()).isEqualTo(CleanupTaskStatus.PENDING);
        assertThat(failed.getAttempts()).isEqualTo(1);
        assertThat(failed.getLastError()).isNotNull();
        assertThat(failed.getDueAt()).isAfter(Instant.now(clock));

        ((MutableClock) clock).advance(Duration.ofSeconds(61));
        retentionService.sweep();

        PrintingJob jobAfterRetry = job(completed.jobId());
        assertThat(jobAfterRetry.getStatus()).isEqualTo(JobStatus.EXPIRED);
        assertThat(jobAfterRetry.getDocument().getDeletedAt()).isNotNull();
        assertThat(storage.contains(objectKey)).isFalse();

        CleanupTask done = cleanupTaskRepository.findByResourceTypeAndResourceId(
                CleanupResourceType.JOB, completed.jobId()).get(0);
        assertThat(done.getStatus()).isEqualTo(CleanupTaskStatus.DONE);
        assertThat(done.getAttempts()).isEqualTo(2);
    }

    @Test
    void receiptReadsDocumentDeletedAtFromJobWithoutBeingModified() throws Exception {
        AuthResponse owner = registerUser("retention4@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Receipt Retention Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Receipt Device");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(),
                "retention-receipt-1");
        ClaimResponse attempt = claim(owner, created.job().id(), device.id());
        ReceiptResponse receipt = complete(owner, attempt.attemptId(), "Printer",
                "retention-complete-1");
        assertThat(receipt.documentDeletedAt()).isNull();

        ((MutableClock) clock).advance(Duration.ofHours(25));
        retentionService.sweep();

        AuthResponse fresh = login(owner.user().email());
        MvcResult result = mockMvc.perform(get("/api/v1/receipts/{id}", receipt.id())
                        .header("Authorization", bearer(fresh)))
                .andExpect(status().isOk())
                .andReturn();
        ReceiptResponse after = objectMapper.readValue(
                result.getResponse().getContentAsString(), ReceiptResponse.class);
        assertThat(after.documentDeletedAt()).isNotNull();
        assertThat(after.documentDeletedAt()).isEqualTo(job(created.job().id())
                .getDocument().getDeletedAt());
    }

    private AuthResponse login(String email) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                        .content(json(new LoginRequest(email, DEFAULT_PASSWORD))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                AuthResponse.class);
    }
}
