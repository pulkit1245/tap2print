package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.FailureReason;
import com.pulkit.tap2print.attempts.dto.FailAttemptRequest;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.receipts.Receipt;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class FailRequeueTest extends PrintingTestBase {

    @Test
    void failCanRequeueAndNeverProducesAReceipt() throws Exception {
        AuthResponse owner = registerUser("failowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Fail Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Fail Device");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(), "fail-job-1");
        String jobId = created.job().id();

        ClaimResponse first = claim(owner, jobId, device.id());
        fail(owner, first.attemptId(), FailureReason.PAPER_JAM, true);
        assertThat(getJob(owner, jobId).status()).isEqualTo(JobStatus.QUEUED);
        assertThat(mongoTemplate.count(new Query(), Receipt.class)).isZero();

        ClaimResponse second = claim(owner, jobId, device.id());
        fail(owner, second.attemptId(), FailureReason.PRINTER_OFFLINE, false);
        assertThat(getJob(owner, jobId).status()).isEqualTo(JobStatus.PRINT_FAILED);

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/requeue", jobId)
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk());
        assertThat(getJob(owner, jobId).status()).isEqualTo(JobStatus.QUEUED);

        ClaimResponse third = claim(owner, jobId, device.id());
        complete(owner, third.attemptId(), "Printer", "fail-then-complete");

        assertThat(getJob(owner, jobId).status()).isEqualTo(JobStatus.PRINTED);
        assertThat(mongoTemplate.count(new Query(), Receipt.class)).isEqualTo(1);
    }

    private void fail(AuthResponse owner, String attemptId, FailureReason reason, boolean requeue)
            throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/print-attempts/{id}/fail", attemptId)
                                .header("Authorization", bearer(owner))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(new FailAttemptRequest(reason, "test failure",
                                        requeue))))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(result.getResponse().getContentAsString()).contains("FAILED");
    }
}
