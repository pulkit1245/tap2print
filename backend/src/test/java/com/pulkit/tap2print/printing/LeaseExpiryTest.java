package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.AttemptStatus;
import com.pulkit.tap2print.attempts.PrintAttempt;
import com.pulkit.tap2print.attempts.PrintAttemptRepository;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class LeaseExpiryTest extends PrintingTestBase {

    @Autowired
    private JobScheduler jobScheduler;

    @Autowired
    private PrintAttemptRepository attemptRepository;

    @Autowired
    private PrintingJobRepository jobRepository;

    @Test
    void expiredLeaseIsFencedAndCanBeRequeued() throws Exception {
        AuthResponse owner = registerUser("leaseowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Lease Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Lease Device");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(), "lease-job-1");
        ClaimResponse claim = claim(owner, created.job().id(), device.id());

        ((MutableClock) clock).advance(Duration.ofMinutes(6));
        jobScheduler.reconcileExpiredLeases();

        assertThat(getJob(owner, created.job().id()).status()).isEqualTo(JobStatus.PRINT_FAILED);
        PrintAttempt attempt = attemptRepository.findById(claim.attemptId()).orElseThrow();
        assertThat(attempt.getStatus()).isEqualTo(AttemptStatus.ABANDONED);

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/requeue", created.job().id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk());
        assertThat(getJob(owner, created.job().id()).status()).isEqualTo(JobStatus.QUEUED);
    }

    @Test
    void dueScheduledJobsArePromotedToQueued() {
        Instant now = Instant.now(clock);
        PrintingJob job = PrintingJob.builder()
                .id(UUID.randomUUID().toString())
                .shopId("shop-1")
                .status(JobStatus.SCHEDULED)
                .createdAt(now)
                .updatedAt(now)
                .expiresAt(now.plus(Duration.ofHours(24)))
                .scheduledFor(now.minusSeconds(1))
                .source(JobSource.CUSTOMER_QR)
                .version(0L)
                .build();
        mongoTemplate.insert(job);

        jobScheduler.promoteScheduledJobs();

        assertThat(jobRepository.findById(job.getId()).orElseThrow().getStatus())
                .isEqualTo(JobStatus.QUEUED);
    }
}
