package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.dto.CompleteAttemptRequest;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.receipts.Receipt;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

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
class CompleteIdempotencyTest extends PrintingTestBase {

    @Test
    void tenParallelCompletionsProduceOneReceipt() throws Exception {
        AuthResponse owner = registerUser("completeowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Complete Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Complete Device");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(), "complete-job-1");
        ClaimResponse claim = claim(owner, created.job().id(), device.id());

        int threads = 10;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<MvcResult>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                return mockMvc.perform(
                                post("/api/v1/print-attempts/{id}/complete", claim.attemptId())
                                        .header("Authorization", bearer(owner))
                                        .header("Idempotency-Key", "complete-key-1")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json(new CompleteAttemptRequest("Printer A"))))
                        .andReturn();
            }));
        }

        ready.await(10, TimeUnit.SECONDS);
        start.countDown();

        List<String> receiptNumbers = new ArrayList<>();
        for (Future<MvcResult> future : futures) {
            MvcResult result = future.get(30, TimeUnit.SECONDS);
            assertThat(result.getResponse().getStatus()).isEqualTo(200);
            ReceiptResponse receipt = objectMapper.readValue(
                    result.getResponse().getContentAsString(), ReceiptResponse.class);
            receiptNumbers.add(receipt.receiptNumber());
        }
        pool.shutdownNow();

        assertThat(receiptNumbers).hasSize(threads);
        assertThat(receiptNumbers.stream().distinct().count()).isEqualTo(1);
        assertThat(mongoTemplate.count(new Query(), Receipt.class)).isEqualTo(1);
        assertThat(getJob(owner, created.job().id()).status()).isEqualTo(JobStatus.PRINTED);
    }
}
