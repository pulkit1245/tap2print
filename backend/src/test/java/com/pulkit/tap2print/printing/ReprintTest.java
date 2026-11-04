package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.dto.PrintAttemptResponse;
import com.pulkit.tap2print.attempts.dto.ReprintRequest;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.receipts.Receipt;
import com.pulkit.tap2print.receipts.ReceiptType;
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
class ReprintTest extends PrintingTestBase {

    @Test
    void reprintCreatesANewReceiptAndKeepsTheJobPrinted() throws Exception {
        AuthResponse owner = registerUser("reprintowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Reprint Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Reprint Device");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(), "reprint-job-1");
        ClaimResponse claim = claim(owner, created.job().id(), device.id());
        ReceiptResponse original = complete(owner, claim.attemptId(), "Printer", "orig-complete");

        int threads = 2;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<MvcResult>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            String key = "reprint-key-" + i;
            futures.add(pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                return mockMvc.perform(
                                post("/api/v1/printing-jobs/{id}/reprints", created.job().id())
                                        .header("Authorization", bearer(owner))
                                        .header("Idempotency-Key", key)
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json(new ReprintRequest(device.id()))))
                        .andReturn();
            }));
        }
        start.countDown();

        PrintAttemptResponse winner = null;
        int createdCount = 0;
        int conflictCount = 0;
        for (Future<MvcResult> future : futures) {
            MvcResult result = future.get(30, TimeUnit.SECONDS);
            int status = result.getResponse().getStatus();
            if (status == 201) {
                createdCount++;
                winner = readAttempt(result);
            } else if (status == 409) {
                conflictCount++;
            }
        }
        pool.shutdownNow();

        assertThat(createdCount).isEqualTo(1);
        assertThat(conflictCount).isEqualTo(1);
        assertThat(winner).isNotNull();
        assertThat(winner.type()).isEqualTo(com.pulkit.tap2print.attempts.AttemptType.REPRINT);

        ReceiptResponse reprint = complete(owner, winner.id(), "Printer", "reprint-complete");
        assertThat(reprint.type()).isEqualTo(ReceiptType.REPRINT);
        assertThat(reprint.originalReceiptId()).isEqualTo(original.id());
        assertThat(reprint.amountMinor()).isEqualTo(original.amountMinor());
        assertThat(reprint.pages()).isEqualTo(original.pages());
        assertThat(getJob(owner, created.job().id()).status()).isEqualTo(JobStatus.PRINTED);
        assertThat(mongoTemplate.count(new Query(), Receipt.class)).isEqualTo(2);
    }
}
