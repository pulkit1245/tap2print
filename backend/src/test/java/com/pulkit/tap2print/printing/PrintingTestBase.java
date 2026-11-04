package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.MongoTestBase;
import com.pulkit.tap2print.attempts.dto.PrintAttemptResponse;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.Platform;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.devices.dto.RegisterDeviceRequest;
import com.pulkit.tap2print.printing.dto.ClaimRequest;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.CreateWalkInJobRequest;
import com.pulkit.tap2print.printing.dto.JobDocumentRequest;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.dto.CreateShopRequest;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

public abstract class PrintingTestBase extends MongoTestBase {

    protected ShopResponse createShop(AuthResponse owner, String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops")
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new CreateShopRequest(name, "Addr", "999", null))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                ShopResponse.class);
    }

    protected DeviceResponse registerDevice(AuthResponse owner, String shopId, String name)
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

    protected WalkInJobCreatedResponse createWalkInJob(AuthResponse owner, String shopId,
                                                       String idempotencyKey,
                                                       CreateWalkInJobRequest request)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops/{id}/printing-jobs", shopId)
                        .header("Authorization", bearer(owner))
                        .header("Idempotency-Key", idempotencyKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(request)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                WalkInJobCreatedResponse.class);
    }

    protected WalkInJobCreatedResponse createDefaultJob(AuthResponse owner, String shopId,
                                                        String idempotencyKey)
            throws Exception {
        return createWalkInJob(owner, shopId, idempotencyKey, defaultRequest());
    }

    protected CreateWalkInJobRequest defaultRequest() {
        return new CreateWalkInJobRequest(
                "Walk-in customer",
                new PrintOptionsRequest(1, ColorMode.BW, "A4", false, null),
                new JobDocumentRequest("ticket.pdf", "application/pdf", 1024L, 5, null));
    }

    protected ClaimResponse claim(AuthResponse owner, String jobId, String deviceId)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/printing-jobs/{id}/claim", jobId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new ClaimRequest(deviceId))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                ClaimResponse.class);
    }

    protected ReceiptResponse complete(AuthResponse owner, String attemptId, String printerLabel,
                                       String idempotencyKey) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/print-attempts/{id}/complete", attemptId)
                        .header("Authorization", bearer(owner))
                        .header("Idempotency-Key", idempotencyKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new com.pulkit.tap2print.attempts.dto
                                .CompleteAttemptRequest(printerLabel))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                ReceiptResponse.class);
    }

    protected PrintingJobResponse getJob(AuthResponse owner, String jobId) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/printing-jobs/{id}", jobId)
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PrintingJobResponse.class);
    }

    protected PrintAttemptResponse readAttempt(MvcResult result) throws Exception {
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PrintAttemptResponse.class);
    }
}
