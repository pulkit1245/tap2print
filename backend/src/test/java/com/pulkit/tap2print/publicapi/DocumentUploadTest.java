package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.common.Hashing;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadRequest;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.shops.dto.UpdateShopSettingsRequest;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class DocumentUploadTest extends PublicFlowTestBase {

    @Test
    void jpegImageIsConvertedToPdf() throws Exception {
        AuthResponse owner = registerUser("docjpeg@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "JPEG Shop");
        byte[] image = image("jpg", 640, 480);
        PrintingJob job = uploadAndComplete(owner, shop.id(), "photo.jpg", "image/jpeg", image);

        assertPdfArtifact(job, 1);
    }

    @Test
    void pngImageIsConvertedToPdf() throws Exception {
        AuthResponse owner = registerUser("docpng@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "PNG Shop");
        byte[] image = image("png", 320, 640);
        PrintingJob job = uploadAndComplete(owner, shop.id(), "scan.png", "image/png", image);

        assertPdfArtifact(job, 1);
    }

    @Test
    void textFileIsConvertedToPdf() throws Exception {
        AuthResponse owner = registerUser("doctxt@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Text Shop");
        byte[] text = "Tap2Print ticket\nSecond line\nThird line\n".getBytes(StandardCharsets.UTF_8);
        PrintingJob job = uploadAndComplete(owner, shop.id(), "notes.txt", "text/plain", text);

        assertPdfArtifact(job, 1);
    }

    @Test
    void docxFileIsConvertedToPdf() throws Exception {
        AuthResponse owner = registerUser("docdocx@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "DOCX Shop");
        byte[] docx = docx("Hello from Tap2Print", "Second paragraph");
        PrintingJob job = uploadAndComplete(owner, shop.id(), "letter.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx);

        assertPdfArtifact(job, 1);
    }

    @Test
    void legacyDocIsAcceptedAtInitiateAndCorruptPayloadIsRejected() throws Exception {
        AuthResponse owner = registerUser("doclegacy@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Legacy Doc Shop");
        String token = qrToken(createQrSession(owner, shop.id()));
        byte[] bytes = "legacy".getBytes(StandardCharsets.UTF_8);

        PublicUploadCreatedResponse created = initiateUpload(token,
                "legacy-" + UUID.randomUUID(),
                uploadRequest("old.doc", "application/msword", (long) bytes.length,
                        options()));
        String objectKey = storage.keyFromUploadUrl(created.uploadUrl());
        storage.putFromUploadUrl(created.uploadUrl(), "application/msword", bytes);

        mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                        .header("X-Upload-Token", created.uploadToken()))
                .andExpect(status().isBadRequest());

        assertThat(jobStatus(created.jobId())).isEqualTo(JobStatus.UPLOAD_FAILED);
        assertThat(storage.contains(objectKey)).isFalse();
    }

    @Test
    void unsupportedTypeIsRejectedAtInitiate() throws Exception {
        AuthResponse owner = registerUser("doczip@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Unsupported Shop");
        String token = qrToken(createQrSession(owner, shop.id()));

        mockMvc.perform(post("/api/v1/public/qr/{token}/uploads", token)
                        .header("Idempotency-Key", "zip-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(uploadRequest("bundle.zip", "application/zip", 100L,
                                options()))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void spoofedPdfMagicBytesAreRejectedAndObjectDeleted() throws Exception {
        AuthResponse owner = registerUser("docspoof@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Spoof Shop");
        byte[] png = image("png", 64, 64);
        assertRejectedAndDeleted(owner, shop.id(), "fake.pdf", "application/pdf", png);
    }

    @Test
    void spoofedDocxPayloadIsRejectedAndObjectDeleted() throws Exception {
        AuthResponse owner = registerUser("docspoofdocx@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Spoof Docx Shop");
        byte[] pdf = pdf(1);
        assertRejectedAndDeleted(owner, shop.id(), "fake.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pdf);
    }

    @Test
    void declaredSizeOverShopLimitIsRejected() throws Exception {
        AuthResponse owner = registerUser("docsize@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Size Limit Shop");
        setLimits(owner, shop.id(), 1, 200);
        String token = qrToken(createQrSession(owner, shop.id()));

        mockMvc.perform(post("/api/v1/public/qr/{token}/uploads", token)
                        .header("Idempotency-Key", "size-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(uploadRequest("big.txt", "text/plain",
                                2L * 1024 * 1024, options()))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void convertedDocumentOverPageLimitIsRejectedAndObjectDeleted() throws Exception {
        AuthResponse owner = registerUser("docpages@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Page Limit Shop");
        setLimits(owner, shop.id(), 25, 1);
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 200; i++) {
            text.append("Line ").append(i).append(" of a long text document that wraps.\n");
        }
        byte[] bytes = text.toString().getBytes(StandardCharsets.UTF_8);
        assertRejectedAndDeleted(owner, shop.id(), "long.txt", "text/plain", bytes);
    }

    @Test
    void singlePdfUploadRemainsBackwardsCompatible() throws Exception {
        AuthResponse owner = registerUser("docpdfcompat@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Compat Shop");
        byte[] pdf = pdf(2);
        PrintingJob job = uploadAndComplete(owner, shop.id(), "existing.pdf",
                "application/pdf", pdf);

        assertPdfArtifact(job, 2);
        assertThat(storage.bytes(job.getDocument().getObjectKey())).isEqualTo(pdf);
    }

    private PrintingJob uploadAndComplete(AuthResponse owner, String shopId, String filename,
                                          String contentType, byte[] bytes) throws Exception {
        QrSessionCreatedResponse session = createQrSession(owner, shopId);
        PublicUploadCreatedResponse created = initiateUpload(qrToken(session),
                "doc-" + UUID.randomUUID(),
                new PublicUploadRequest(filename, contentType, (long) bytes.length, options(),
                        null, null));
        storage.putFromUploadUrl(created.uploadUrl(), contentType, bytes);
        complete(created.jobId(), created.uploadToken());
        return job(created.jobId());
    }

    private void assertRejectedAndDeleted(AuthResponse owner, String shopId, String filename,
                                          String contentType, byte[] bytes) throws Exception {
        QrSessionCreatedResponse session = createQrSession(owner, shopId);
        PublicUploadCreatedResponse created = initiateUpload(qrToken(session),
                "reject-" + UUID.randomUUID(),
                new PublicUploadRequest(filename, contentType, (long) bytes.length, options(),
                        null, null));
        String objectKey = storage.keyFromUploadUrl(created.uploadUrl());
        storage.putFromUploadUrl(created.uploadUrl(), contentType, bytes);

        mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                        .header("X-Upload-Token", created.uploadToken()))
                .andExpect(status().isBadRequest());

        assertThat(jobStatus(created.jobId())).isEqualTo(JobStatus.UPLOAD_FAILED);
        assertThat(storage.contains(objectKey)).isFalse();
    }

    private void assertPdfArtifact(PrintingJob job, int expectedPages) {
        assertThat(job.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(job.getDocument().getContentType()).isEqualTo("application/pdf");
        assertThat(job.getDocument().getFilenameSanitized()).endsWith(".pdf");
        assertThat(job.getDocument().getPageCount()).isEqualTo(expectedPages);
        byte[] stored = storage.bytes(job.getDocument().getObjectKey());
        assertThat(stored.length).isEqualTo(job.getDocument().getSizeBytes());
        assertThat(job.getDocument().getChecksumSha256()).isEqualTo(Hashing.sha256Hex(stored));
        assertThat(new String(stored, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
    }

    private void setLimits(AuthResponse owner, String shopId, int maxFileSizeMb, int maxPages)
            throws Exception {
        mockMvc.perform(patch("/api/v1/shops/{id}/settings", shopId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new UpdateShopSettingsRequest(null, null, null, null,
                                maxFileSizeMb, maxPages, null, null))))
                .andExpect(status().isOk());
    }

    private PrintOptionsRequest options() {
        return new PrintOptionsRequest(1, com.pulkit.tap2print.printing.ColorMode.BW, "A4",
                false, null);
    }

    private byte[] image(String format, int width, int height) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        try {
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, width, height);
            graphics.setColor(Color.BLACK);
            graphics.drawString("Tap2Print", 10, Math.max(20, height / 2));
        } finally {
            graphics.dispose();
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, format, out);
        return out.toByteArray();
    }

    private byte[] docx(String... paragraphs) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry("[Content_Types].xml"));
            zip.write(("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                    + "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"/>")
                    .getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
            zip.putNextEntry(new ZipEntry("word/document.xml"));
            StringBuilder xml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
            xml.append("<w:document xmlns:w=\"http://schemas.openxmlformats.org/")
                    .append("wordprocessingml/2006/main\"><w:body>");
            for (String paragraph : paragraphs) {
                xml.append("<w:p><w:r><w:t>").append(escape(paragraph))
                        .append("</w:t></w:r></w:p>");
            }
            xml.append("</w:body></w:document>");
            zip.write(xml.toString().getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
        }
        return out.toByteArray();
    }

    private String escape(String value) {
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
