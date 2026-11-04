package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.PrintAttempt;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.dto.ClaimRequest;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.MediaType;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@Import(TestClockConfig.class)
class ClaimConcurrencyTest extends PrintingTestBase {

    @Test
    void onlyOneOfTwentyConcurrentClaimsWins() throws Exception {
        AuthResponse owner = registerUser("claimowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Claim Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Claim Device");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(), "claim-job-1");
        String jobId = created.job().id();

        int threads = 20;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                return mockMvc.perform(post("/api/v1/printing-jobs/{id}/claim", jobId)
                                .header("Authorization", bearer(owner))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(new ClaimRequest(device.id()))))
                        .andReturn().getResponse().getStatus();
            }));
        }

        ready.await(10, TimeUnit.SECONDS);
        start.countDown();

        int success = 0;
        int conflict = 0;
        List<Integer> other = new ArrayList<>();
        for (Future<Integer> future : futures) {
            int status = future.get(30, TimeUnit.SECONDS);
            if (status == 200) {
                success++;
            } else if (status == 409) {
                conflict++;
            } else {
                other.add(status);
            }
        }
        pool.shutdownNow();

        assertThat(success).isEqualTo(1);
        assertThat(conflict).isEqualTo(threads - 1);
        assertThat(other).isEmpty();
        assertThat(mongoTemplate.count(new Query(), PrintAttempt.class)).isEqualTo(1);
        assertThat(getJob(owner, jobId).status()).isEqualTo(JobStatus.PRINTING);
    }
}
