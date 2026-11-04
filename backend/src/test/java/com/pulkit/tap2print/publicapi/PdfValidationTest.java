package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.shops.dto.UpdateShopSettingsRequest;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class PdfValidationTest extends PublicFlowTestBase {

    @Test
    void encryptedPdfIsRejected() throws Exception {
        AuthResponse owner = registerUser("pdfenc@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "PDF Encrypted Shop");
        assertRejected(owner, shop.id(), encryptedPdf(1));
    }

    @Test
    void corruptPdfIsRejected() throws Exception {
        AuthResponse owner = registerUser("pdfcorrupt@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "PDF Corrupt Shop");
        assertRejected(owner, shop.id(), "%PDF-1.4\nthis is not a real pdf".getBytes());
    }

    @Test
    void tooManyPagesIsRejected() throws Exception {
        AuthResponse owner = registerUser("pdfpages@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "PDF Pages Shop");

        mockMvc.perform(patch("/api/v1/shops/{id}/settings", shop.id())
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new UpdateShopSettingsRequest(null, null, null, null,
                                null, 2, null, null))))
                .andExpect(status().isOk());

        assertRejected(owner, shop.id(), pdf(3));
    }

    private void assertRejected(AuthResponse owner, String shopId, byte[] bytes) throws Exception {
        QrSessionCreatedResponse session = createQrSession(owner, shopId);
        PublicUploadCreatedResponse created = initiateUpload(qrToken(session),
                "pdf-" + UUID.randomUUID(), uploadRequest("bad.pdf", bytes.length));
        String objectKey = storage.keyFromUploadUrl(created.uploadUrl());
        storage.putFromUploadUrl(created.uploadUrl(), bytes);

        mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                        .header("X-Upload-Token", created.uploadToken()))
                .andExpect(status().isBadRequest());

        assertThat(jobStatus(created.jobId())).isEqualTo(JobStatus.UPLOAD_FAILED);
        assertThat(storage.contains(objectKey)).isFalse();
    }
}
