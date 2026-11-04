package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationRequest;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class ShopIsolationTest extends PublicFlowTestBase {

    @Test
    void qrSessionsAreShopScoped() throws Exception {
        AuthResponse ownerA = registerUser("isolation-a@example.com", Role.SHOPKEEPER);
        ShopResponse shopA = createShop(ownerA, "Isolation Shop A");
        QrSessionCreatedResponse sessionA = createQrSession(ownerA, shopA.id());

        AuthResponse ownerB = registerUser("isolation-b@example.com", Role.SHOPKEEPER);
        ShopResponse shopB = createShop(ownerB, "Isolation Shop B");

        mockMvc.perform(post("/api/v1/shops/{id}/qr-sessions", shopA.id())
                        .header("Authorization", bearer(ownerB)))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/v1/shops/{id}/qr-sessions/{sessionId}",
                        shopA.id(), sessionA.sessionId())
                        .header("Authorization", bearer(ownerB)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/public/qr/{token}", qrToken(sessionA)))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/shops/{id}/printing-jobs", shopB.id())
                        .header("Authorization", bearer(ownerB)))
                .andExpect(status().isOk());
    }

    @Test
    void downloadAuthorizationDoesNotCrossShops() throws Exception {
        AuthResponse ownerA = registerUser("isolation-owner-a@example.com", Role.SHOPKEEPER);
        ShopResponse shopA = createShop(ownerA, "Isolation Downloads A");
        DeviceResponse deviceA = registerDevice(ownerA, shopA.id(), "Device A");
        CompletedJob completed = completeUpload(ownerA, shopA.id(), 1);

        AuthResponse ownerB = registerUser("isolation-owner-b@example.com", Role.SHOPKEEPER);
        ShopResponse shopB = createShop(ownerB, "Isolation Downloads B");
        DeviceResponse deviceB = registerDevice(ownerB, shopB.id(), "Device B");

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/download-authorization",
                        completed.jobId())
                        .header("Authorization", bearer(ownerB))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new DownloadAuthorizationRequest(deviceB.id()))))
                .andExpect(status().isForbidden());

        assertThat(job(completed.jobId()).getShopId()).isEqualTo(shopA.id());
        assertThat(deviceA.shopId()).isEqualTo(shopA.id());
    }
}
