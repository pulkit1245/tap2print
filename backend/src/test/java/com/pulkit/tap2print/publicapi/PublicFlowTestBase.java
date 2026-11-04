package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.printing.ColorMode;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.printing.PrintingTestBase;
import com.pulkit.tap2print.publicapi.dto.PublicQrInfoResponse;
import com.pulkit.tap2print.publicapi.dto.PublicTrackingResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCompleteResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadRequest;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.storage.InMemoryStorageService;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.io.ByteArrayOutputStream;
import java.time.Instant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

public abstract class PublicFlowTestBase extends PrintingTestBase {

    @Autowired
    protected InMemoryStorageService storage;

    @Autowired
    protected PrintingJobRepository jobRepository;

    protected QrSessionCreatedResponse createQrSession(AuthResponse owner, String shopId)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops/{id}/qr-sessions", shopId)
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                QrSessionCreatedResponse.class);
    }

    protected String qrToken(QrSessionCreatedResponse session) {
        return session.url().substring(session.url().lastIndexOf("/s/") + 3);
    }

    protected PublicQrInfoResponse qrInfo(String token) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/public/qr/{token}", token))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PublicQrInfoResponse.class);
    }

    protected PublicUploadCreatedResponse initiateUpload(String token, String idempotencyKey,
                                                         PublicUploadRequest request)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/public/qr/{token}/uploads", token)
                        .header("Idempotency-Key", idempotencyKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(request)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PublicUploadCreatedResponse.class);
    }

    protected PublicUploadCompleteResponse complete(String jobId, String uploadToken)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", jobId)
                        .header("X-Upload-Token", uploadToken))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PublicUploadCompleteResponse.class);
    }

    protected PublicTrackingResponse track(String trackingToken) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/public/track/{token}", trackingToken))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PublicTrackingResponse.class);
    }

    protected void deleteDocument(String trackingToken, int expectedStatus) throws Exception {
        mockMvc.perform(delete("/api/v1/public/track/{token}/document", trackingToken))
                .andExpect(status().is(expectedStatus));
    }

    protected PublicUploadRequest uploadRequest(String filename, long sizeBytes) {
        return uploadRequest(filename, "application/pdf", sizeBytes,
                new PrintOptionsRequest(1, ColorMode.BW, "A4", false, null));
    }

    protected PublicUploadRequest uploadRequest(String filename, String contentType, long sizeBytes,
                                                PrintOptionsRequest options) {
        return new PublicUploadRequest(filename, contentType, sizeBytes, options, null, null);
    }

    protected CompletedJob completeUpload(AuthResponse owner, String shopId, int pages)
            throws Exception {
        return completeUpload(owner, shopId, pdf(pages));
    }

    protected CompletedJob completeUpload(AuthResponse owner, String shopId, byte[] pdf)
            throws Exception {
        QrSessionCreatedResponse session = createQrSession(owner, shopId);
        String token = qrToken(session);
        PublicUploadCreatedResponse created = initiateUpload(token,
                "upload-" + java.util.UUID.randomUUID(),
                uploadRequest("test.pdf", pdf.length));
        storage.putFromUploadUrl(created.uploadUrl(), pdf);
        PublicUploadCompleteResponse completed = complete(created.jobId(), created.uploadToken());
        return new CompletedJob(shopId, created.jobId(), completed.trackingToken(),
                completed.pickupCode(), completed.expiresAt());
    }

    protected byte[] pdf(int pages) throws Exception {
        try (PDDocument document = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                document.addPage(new PDPage());
            }
            document.save(out);
            return out.toByteArray();
        }
    }

    protected byte[] encryptedPdf(int pages) throws Exception {
        try (PDDocument document = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                document.addPage(new PDPage());
            }
            AccessPermission permission = new AccessPermission();
            StandardProtectionPolicy policy =
                    new StandardProtectionPolicy("owner-pass", "user-pass", permission);
            policy.setEncryptionKeyLength(128);
            document.protect(policy);
            document.save(out);
            return out.toByteArray();
        }
    }

    protected PrintingJob job(String jobId) {
        return jobRepository.findById(jobId).orElseThrow();
    }

    protected JobStatus jobStatus(String jobId) {
        return job(jobId).getStatus();
    }

    protected record CompletedJob(String shopId, String jobId, String trackingToken,
                                  String pickupCode, Instant expiresAt) {
    }
}
