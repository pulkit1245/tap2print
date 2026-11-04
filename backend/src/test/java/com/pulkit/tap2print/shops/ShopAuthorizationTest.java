package com.pulkit.tap2print.shops;

import com.pulkit.tap2print.MongoTestBase;
import com.pulkit.tap2print.attempts.FailureReason;
import com.pulkit.tap2print.attempts.dto.CompleteAttemptRequest;
import com.pulkit.tap2print.attempts.dto.ExtendLeaseRequest;
import com.pulkit.tap2print.attempts.dto.FailAttemptRequest;
import com.pulkit.tap2print.attempts.dto.ReprintRequest;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.Platform;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.devices.dto.RegisterDeviceRequest;
import com.pulkit.tap2print.printing.ColorMode;
import com.pulkit.tap2print.printing.dto.ClaimRequest;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.CreateWalkInJobRequest;
import com.pulkit.tap2print.printing.dto.JobDocumentRequest;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.printing.dto.VerifyPickupRequest;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.dto.AddMemberRequest;
import com.pulkit.tap2print.shops.dto.CreateShopRequest;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.shops.dto.UpdateShopSettingsRequest;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class ShopAuthorizationTest extends MongoTestBase {

    @Test
    void customerCannotCreateShop() throws Exception {
        AuthResponse customer = registerUser("customer@example.com", Role.CUSTOMER);

        mockMvc.perform(post("/api/v1/shops")
                        .header("Authorization", bearer(customer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new CreateShopRequest("Shop", "Addr", "999", null))))
                .andExpect(status().isForbidden());
    }

    @Test
    void nonMemberCannotReadShop() throws Exception {
        AuthResponse owner = registerUser("owner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Owner Shop");

        AuthResponse outsider = registerUser("outsider@example.com", Role.SHOPKEEPER);

        mockMvc.perform(get("/api/v1/shops/{id}", shop.id())
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());
    }

    @Test
    void staffCannotChangeSettings() throws Exception {
        AuthResponse owner = registerUser("owner2@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Owner Shop 2");

        AuthResponse staff = registerUser("staff@example.com", Role.SHOPKEEPER);
        mockMvc.perform(post("/api/v1/shops/{id}/members", shop.id())
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new AddMemberRequest("staff@example.com"))))
                .andExpect(status().isCreated());

        mockMvc.perform(patch("/api/v1/shops/{id}/settings", shop.id())
                        .header("Authorization", bearer(staff))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new UpdateShopSettingsRequest(null, null, null, null, null,
                                null, null, null))))
                .andExpect(status().isForbidden());
    }

    @Test
    void lastOwnerCannotBeRemoved() throws Exception {
        AuthResponse owner = registerUser("owner3@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Owner Shop 3");

        mockMvc.perform(delete("/api/v1/shops/{id}/members/{userId}", shop.id(), owner.user().id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void invalidSettingsAreRejected() throws Exception {
        AuthResponse owner = registerUser("owner4@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Owner Shop 4");

        mockMvc.perform(patch("/api/v1/shops/{id}/settings", shop.id())
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new UpdateShopSettingsRequest(null, null, null, 60, 51, 200,
                                null, null))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void ownerCanAddStaffAndRemoveThem() throws Exception {
        AuthResponse owner = registerUser("owner5@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Owner Shop 5");

        AuthResponse staff = registerUser("staff5@example.com", Role.SHOPKEEPER);

        MvcResult added = mockMvc.perform(post("/api/v1/shops/{id}/members", shop.id())
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new AddMemberRequest("staff5@example.com"))))
                .andExpect(status().isCreated())
                .andReturn();
        assertThat(added.getResponse().getContentAsString()).contains("STAFF");

        mockMvc.perform(delete("/api/v1/shops/{id}/members/{userId}", shop.id(), staff.user().id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/v1/shops/{id}", shop.id())
                        .header("Authorization", bearer(staff)))
                .andExpect(status().isForbidden());
    }

    @Test
    void printingEndpointsRejectNonMembers() throws Exception {
        AuthResponse owner = registerUser("printauth-owner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Print Auth Shop");
        DeviceResponse device = registerPrintDevice(owner, shop.id(), "Auth Device");
        WalkInJobCreatedResponse created = createPrintJob(owner, shop.id(), "auth-job-1");
        String jobId = created.job().id();

        AuthResponse outsider = registerUser("printauth-outsider@example.com", Role.SHOPKEEPER);

        mockMvc.perform(post("/api/v1/shops/{id}/printing-jobs", shop.id())
                        .header("Authorization", bearer(outsider))
                        .header("Idempotency-Key", "outsider-job")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(printJobRequest())))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/shops/{id}/printing-jobs", shop.id())
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/printing-jobs/{id}", jobId)
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/cancel", jobId)
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/requeue", jobId)
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/claim", jobId)
                        .header("Authorization", bearer(outsider))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new ClaimRequest(device.id()))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/verify-pickup", jobId)
                        .header("Authorization", bearer(outsider))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new VerifyPickupRequest("123456"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/reprints", jobId)
                        .header("Authorization", bearer(outsider))
                        .header("Idempotency-Key", "outsider-reprint")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new ReprintRequest(device.id()))))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/printing-jobs/{id}/receipts", jobId)
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/shops/{id}/receipts", shop.id())
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        MvcResult claimResult = mockMvc.perform(post("/api/v1/printing-jobs/{id}/claim", jobId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new ClaimRequest(device.id()))))
                .andExpect(status().isOk())
                .andReturn();
        ClaimResponse claim = objectMapper.readValue(
                claimResult.getResponse().getContentAsString(), ClaimResponse.class);

        mockMvc.perform(post("/api/v1/print-attempts/{id}/fail", claim.attemptId())
                        .header("Authorization", bearer(outsider))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new FailAttemptRequest(FailureReason.OTHER, null, false))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/print-attempts/{id}/extend-lease", claim.attemptId())
                        .header("Authorization", bearer(outsider))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new ExtendLeaseRequest(device.id()))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/print-attempts/{id}/complete", claim.attemptId())
                        .header("Authorization", bearer(outsider))
                        .header("Idempotency-Key", "outsider-complete")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new CompleteAttemptRequest("Printer"))))
                .andExpect(status().isForbidden());

        MvcResult completeResult = mockMvc.perform(
                        post("/api/v1/print-attempts/{id}/complete", claim.attemptId())
                                .header("Authorization", bearer(owner))
                                .header("Idempotency-Key", "owner-complete")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(new CompleteAttemptRequest("Printer"))))
                .andExpect(status().isOk())
                .andReturn();
        ReceiptResponse receipt = objectMapper.readValue(
                completeResult.getResponse().getContentAsString(), ReceiptResponse.class);

        mockMvc.perform(get("/api/v1/receipts/{id}", receipt.id())
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());
    }

    private DeviceResponse registerPrintDevice(AuthResponse owner, String shopId, String name)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops/{id}/devices", shopId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RegisterDeviceRequest(Platform.WINDOWS, name, null))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                DeviceResponse.class);
    }

    private WalkInJobCreatedResponse createPrintJob(AuthResponse owner, String shopId,
                                                    String idempotencyKey) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops/{id}/printing-jobs", shopId)
                        .header("Authorization", bearer(owner))
                        .header("Idempotency-Key", idempotencyKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(printJobRequest())))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                WalkInJobCreatedResponse.class);
    }

    private CreateWalkInJobRequest printJobRequest() {
        return new CreateWalkInJobRequest("Walk-in",
                new PrintOptionsRequest(1, ColorMode.BW, "A4", false, null),
                new JobDocumentRequest("doc.pdf", "application/pdf", 100L, 2, null));
    }

    private ShopResponse createShop(AuthResponse owner, String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops")
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new CreateShopRequest(name, "Addr", "999", null))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(), ShopResponse.class);
    }
}
