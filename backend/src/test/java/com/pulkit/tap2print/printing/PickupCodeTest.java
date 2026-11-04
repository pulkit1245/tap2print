package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;
import com.pulkit.tap2print.printing.dto.VerifyPickupRequest;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
@TestPropertySource(properties = "app.printing.pickup-lock-minutes=1")
class PickupCodeTest extends PrintingTestBase {

    @Test
    void fifthWrongCodeLocksPickupAndSuccessWorksAfterLockExpires() throws Exception {
        AuthResponse owner = registerUser("pickupowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Pickup Shop");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(), "pickup-job-1");
        String jobId = created.job().id();
        String code = created.pickupCode();
        assertThat(code).matches("\\d{6}");

        String wrong = (code.charAt(0) == '0' ? "1" : "0") + code.substring(1);

        for (int i = 0; i < 4; i++) {
            verify(owner, jobId, wrong, 400);
        }
        verify(owner, jobId, wrong, 409);
        verify(owner, jobId, code, 409);

        ((MutableClock) clock).advance(Duration.ofMinutes(2));
        verify(owner, jobId, code, 200);

        PrintingJobResponse job = getJob(owner, jobId);
        assertThat(job.pickupVerifiedAt()).isNotNull();
        assertThat(job.pickupLocked()).isFalse();
    }

    private void verify(AuthResponse owner, String jobId, String code, int expectedStatus)
            throws Exception {
        mockMvc.perform(post("/api/v1/printing-jobs/{id}/verify-pickup", jobId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new VerifyPickupRequest(code))))
                .andExpect(status().is(expectedStatus));
    }
}
