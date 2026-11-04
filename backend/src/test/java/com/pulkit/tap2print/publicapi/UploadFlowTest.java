package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.common.Hashing;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCompleteResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class UploadFlowTest extends PublicFlowTestBase {

    @Test
    void happyPathQueuesTheJob() throws Exception {
        AuthResponse owner = registerUser("uploadhappy@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Upload Happy Shop");
        QrSessionCreatedResponse session = createQrSession(owner, shop.id());
        String token = qrToken(session);
        byte[] pdf = pdf(1);

        PublicUploadCreatedResponse created = initiateUpload(token,
                "happy-" + UUID.randomUUID(),
                uploadRequest("..\\..\\invoice.pdf", pdf.length));
        assertThat(created.uploadUrl()).isNotBlank();
        assertThat(created.expiresInSeconds()).isBetween(1L, 300L);

        storage.putFromUploadUrl(created.uploadUrl(), pdf);
        PublicUploadCompleteResponse completed = complete(created.jobId(), created.uploadToken());

        assertThat(completed.trackingToken()).isNotBlank();
        assertThat(completed.pickupCode()).hasSize(6);
        assertThat(completed.expiresAt()).isNotNull();

        PrintingJob job = job(created.jobId());
        assertThat(job.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(job.getDocument().getPageCount()).isEqualTo(1);
        assertThat(job.getDocument().getChecksumSha256()).isEqualTo(Hashing.sha256Hex(pdf));
        assertThat(job.getDocument().getCloudStatus()).isEqualTo(CloudStatus.UPLOADED);
        assertThat(job.getDocument().getFilenameSanitized()).isEqualTo("invoice.pdf");
        assertThat(job.getDocument().getObjectKey())
                .startsWith("shops/" + shop.id() + "/jobs/" + created.jobId() + "/")
                .endsWith(".bin")
                .doesNotContain("invoice.pdf");
        assertThat(job.getTrackingTokenHash()).isEqualTo(Hashing.sha256Hex(completed.trackingToken()));
        assertThat(job.getPickupCodeHash()).isNotEqualTo(completed.pickupCode());
    }

    @Test
    void unsupportedContentTypeIsRejected() throws Exception {
        AuthResponse owner = registerUser("uploadnonpdf@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Upload Unsupported Shop");
        String token = qrToken(createQrSession(owner, shop.id()));

        mockMvc.perform(post("/api/v1/public/qr/{token}/uploads", token)
                        .header("Idempotency-Key", "non-pdf")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(uploadRequest("a.zip", "application/zip", 10L,
                                new com.pulkit.tap2print.printing.dto.PrintOptionsRequest(1,
                                        com.pulkit.tap2print.printing.ColorMode.BW, "A4",
                                        false, null)))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void sizeMismatchFailsTheUploadAndDeletesTheObject() throws Exception {
        AuthResponse owner = registerUser("uploadsize@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Upload Size Shop");
        String token = qrToken(createQrSession(owner, shop.id()));
        byte[] pdf = pdf(1);

        PublicUploadCreatedResponse created = initiateUpload(token,
                "size-" + UUID.randomUUID(),
                uploadRequest("size.pdf", pdf.length + 10L));
        String objectKey = storage.keyFromUploadUrl(created.uploadUrl());
        storage.putFromUploadUrl(created.uploadUrl(), pdf);

        mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                        .header("X-Upload-Token", created.uploadToken()))
                .andExpect(status().isBadRequest());

        PrintingJob job = job(created.jobId());
        assertThat(job.getStatus()).isEqualTo(JobStatus.UPLOAD_FAILED);
        assertThat(storage.contains(objectKey)).isFalse();
    }

    @Test
    void wrongUploadTokenIsForbidden() throws Exception {
        AuthResponse owner = registerUser("uploadtoken@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Upload Token Shop");
        String token = qrToken(createQrSession(owner, shop.id()));
        byte[] pdf = pdf(1);

        PublicUploadCreatedResponse created = initiateUpload(token,
                "token-" + UUID.randomUUID(),
                uploadRequest("token.pdf", pdf.length));
        storage.putFromUploadUrl(created.uploadUrl(), pdf);

        mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                        .header("X-Upload-Token", "wrong-token"))
                .andExpect(status().isForbidden());

        assertThat(jobStatus(created.jobId())).isEqualTo(JobStatus.UPLOADING);
        assertThat(job(created.jobId()).getDocument().getPageCount()).isZero();
    }

    @Test
    void doubleCompleteIsIdempotent() throws Exception {
        AuthResponse owner = registerUser("uploaddouble@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Upload Double Shop");
        QrSessionCreatedResponse session = createQrSession(owner, shop.id());
        byte[] pdf = pdf(1);
        PublicUploadCreatedResponse created = initiateUpload(qrToken(session),
                "double-" + UUID.randomUUID(), uploadRequest("double.pdf", pdf.length));
        storage.putFromUploadUrl(created.uploadUrl(), pdf);
        PublicUploadCompleteResponse first = complete(created.jobId(), created.uploadToken());

        MvcResult second = mockMvc.perform(
                        post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                                .header("X-Upload-Token", created.uploadToken()))
                .andExpect(status().isOk())
                .andReturn();
        PublicUploadCompleteResponse again = objectMapper.readValue(
                second.getResponse().getContentAsString(), PublicUploadCompleteResponse.class);

        assertThat(again.trackingToken()).isEqualTo(first.trackingToken());
        assertThat(again.pickupCode()).isEqualTo(first.pickupCode());
        assertThat(again.expiresAt()).isEqualTo(first.expiresAt());
        assertThat(mongoTemplate.count(new org.springframework.data.mongodb.core.query.Query(),
                PrintingJob.class)).isEqualTo(1);
    }

    @Test
    void futureScheduledUploadBecomesScheduled() throws Exception {
        AuthResponse owner = registerUser("uploadsched@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Upload Schedule Shop");
        QrSessionCreatedResponse session = createQrSession(owner, shop.id());
        byte[] pdf = pdf(1);

        PublicUploadCreatedResponse created = initiateUpload(qrToken(session),
                "sched-" + UUID.randomUUID(),
                new com.pulkit.tap2print.publicapi.dto.PublicUploadRequest(
                        "later.pdf", "application/pdf", (long) pdf.length,
                        new com.pulkit.tap2print.printing.dto.PrintOptionsRequest(1,
                                com.pulkit.tap2print.printing.ColorMode.BW, "A4", false, null),
                        java.time.Instant.now(clock).plusSeconds(3600), null));
        storage.putFromUploadUrl(created.uploadUrl(), pdf);
        complete(created.jobId(), created.uploadToken());

        assertThat(jobStatus(created.jobId())).isEqualTo(JobStatus.SCHEDULED);
    }
}
