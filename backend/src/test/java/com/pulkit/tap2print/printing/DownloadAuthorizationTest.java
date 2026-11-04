package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationRequest;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationResponse;
import com.pulkit.tap2print.publicapi.PublicFlowTestBase;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class DownloadAuthorizationTest extends PublicFlowTestBase {

    @Test
    void memberWithDeviceGetsShortLivedDownload() throws Exception {
        AuthResponse owner = registerUser("downloadok@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Download OK Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Download Device");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);

        MvcResult result = mockMvc.perform(
                        post("/api/v1/printing-jobs/{id}/download-authorization", completed.jobId())
                                .header("Authorization", bearer(owner))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(new DownloadAuthorizationRequest(device.id()))))
                .andExpect(status().isOk())
                .andReturn();
        DownloadAuthorizationResponse response = objectMapper.readValue(
                result.getResponse().getContentAsString(), DownloadAuthorizationResponse.class);

        assertThat(response.url()).startsWith("memory://download/");
        assertThat(response.sizeBytes()).isEqualTo(job(completed.jobId()).getDocument().getSizeBytes());
        assertThat(response.checksumSha256()).isNotBlank();
        assertThat(response.expiresAt()).isAfter(Instant.now(clock));
        assertThat(response.expiresAt()).isBefore(Instant.now(clock).plus(Duration.ofMinutes(3)));
    }

    @Test
    void nonMemberIsForbidden() throws Exception {
        AuthResponse owner = registerUser("downloadnonmember@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Download Non Member Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Download Device");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);
        AuthResponse outsider = registerUser("downloadoutsider@example.com", Role.SHOPKEEPER);

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/download-authorization",
                        completed.jobId())
                        .header("Authorization", bearer(outsider))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new DownloadAuthorizationRequest(device.id()))))
                .andExpect(status().isForbidden());
    }

    @Test
    void expiredJobReturnsGone() throws Exception {
        AuthResponse owner = registerUser("downloadexpired@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Download Expired Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Download Device");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);

        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(completed.jobId())),
                new Update().set("expiresAt", Instant.now(clock).minusSeconds(1)),
                PrintingJob.class);

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/download-authorization",
                        completed.jobId())
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new DownloadAuthorizationRequest(device.id()))))
                .andExpect(status().isGone());
    }

    @Test
    void revokedDeviceIsForbidden() throws Exception {
        AuthResponse owner = registerUser("downloadrevoked@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Download Revoked Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Download Device");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);

        mockMvc.perform(delete("/api/v1/shops/{id}/devices/{deviceId}", shop.id(), device.id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/download-authorization",
                        completed.jobId())
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new DownloadAuthorizationRequest(device.id()))))
                .andExpect(status().isForbidden());
    }
}
