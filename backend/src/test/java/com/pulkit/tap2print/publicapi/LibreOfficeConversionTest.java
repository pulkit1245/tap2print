package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCompleteResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadPartRequest;
import com.pulkit.tap2print.publicapi.dto.PublicUploadRequest;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class LibreOfficeConversionTest extends PublicFlowTestBase {

    @Autowired
    private LibreOfficeConverter libreOfficeConverter;

    @Test
    void combinedUploadMergesPdfAndImageIntoOneJob() throws Exception {
        AuthResponse owner = registerUser("comboowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Combo Shop");
        byte[] pdf = pdf(1);
        byte[] png = image("png", 320, 200);
        String token = qrToken(createQrSession(owner, shop.id()));

        List<PublicUploadPartRequest> parts = List.of(
                new PublicUploadPartRequest("first.pdf", "application/pdf", (long) pdf.length),
                new PublicUploadPartRequest("photo.png", "image/png", (long) png.length));
        long totalSize = (long) pdf.length + png.length;
        PublicUploadCreatedResponse created = initiateUpload(token,
                "combo-" + UUID.randomUUID(),
                new PublicUploadRequest("combined.pdf", "application/pdf", totalSize,
                        new PrintOptionsRequest(1,
                                com.pulkit.tap2print.printing.ColorMode.BW, "A4", false, null),
                        null, null, parts));
        assertThat(created.uploads()).hasSize(2);
        String firstKey = storage.keyFromUploadUrl(created.uploads().get(0).uploadUrl());
        String secondKey = storage.keyFromUploadUrl(created.uploads().get(1).uploadUrl());
        storage.putFromUploadUrl(created.uploads().get(0).uploadUrl(), "application/pdf", pdf);
        storage.putFromUploadUrl(created.uploads().get(1).uploadUrl(), "image/png", png);

        PublicUploadCompleteResponse completed = complete(created.jobId(), created.uploadToken());
        assertThat(completed.pickupCode()).hasSize(6);
        assertThat(completed.trackingToken()).isNotBlank();

        PrintingJob job = job(created.jobId());
        assertThat(job.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(job.getDocument().getContentType()).isEqualTo("application/pdf");
        assertThat(job.getDocument().getPageCount()).isEqualTo(2);
        assertThat(job.getAmountDueMinor()).isEqualTo(400L);
        assertThat(job.getUploadParts()).isNull();
        assertThat(storage.contains(firstKey)).isFalse();
        assertThat(storage.contains(secondKey)).isFalse();
        byte[] storedPdf = storage.bytes(job.getDocument().getObjectKey());
        assertThat(new String(storedPdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        try (PDDocument merged = PDDocument.load(storedPdf)) {
            assertThat(merged.getNumberOfPages()).isEqualTo(2);
        }
    }

    @Test
    void combinedUploadConvertsOfficeDocumentAndMergesInOrder() throws Exception {
        Assumptions.assumeTrue(libreOfficeConverter.isAvailable(),
                "LibreOffice (soffice) is not installed; skipping office conversion test");
        AuthResponse owner = registerUser("combodocx@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Combo Docx Shop");
        byte[] pdf = pdfWithSizes(550, 800);
        byte[] docx = docx("Hello from Tap2Print", "Second paragraph");
        byte[] png = image("png", 640, 360);
        String token = qrToken(createQrSession(owner, shop.id()));

        List<PublicUploadPartRequest> parts = List.of(
                new PublicUploadPartRequest("first.pdf", "application/pdf", (long) pdf.length),
                new PublicUploadPartRequest("letter.docx",
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        (long) docx.length),
                new PublicUploadPartRequest("photo.png", "image/png", (long) png.length));
        long totalSize = (long) pdf.length + docx.length + png.length;
        PublicUploadCreatedResponse created = initiateUpload(token,
                "combo-docx-" + UUID.randomUUID(),
                new PublicUploadRequest("combined.pdf", "application/pdf", totalSize,
                        new PrintOptionsRequest(1,
                                com.pulkit.tap2print.printing.ColorMode.BW, "A4", false, null),
                        null, null, parts));
        assertThat(created.uploads()).hasSize(3);
        storage.putFromUploadUrl(created.uploads().get(0).uploadUrl(), "application/pdf", pdf);
        storage.putFromUploadUrl(created.uploads().get(1).uploadUrl(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                docx);
        storage.putFromUploadUrl(created.uploads().get(2).uploadUrl(), "image/png", png);

        complete(created.jobId(), created.uploadToken());
        PrintingJob job = job(created.jobId());
        assertThat(job.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(job.getDocument().getContentType()).isEqualTo("application/pdf");
        assertThat(job.getDocument().getPageCount()).isGreaterThanOrEqualTo(3);
        assertThat(job.getAmountDueMinor()).isEqualTo(job.getDocument().getPageCount() * 200L);
        assertThat(job.getUploadParts()).isNull();
        byte[] storedPdf = storage.bytes(job.getDocument().getObjectKey());
        try (PDDocument merged = PDDocument.load(storedPdf)) {
            assertThat(merged.getNumberOfPages()).isEqualTo(job.getDocument().getPageCount());
            // First source was a single 550x800 page, proving input order is preserved.
            assertThat(merged.getPage(0).getMediaBox().getWidth()).isEqualTo(550f);
            assertThat(merged.getPage(0).getMediaBox().getHeight()).isEqualTo(800f);
            assertThat(merged.getPage(merged.getNumberOfPages() - 1).getMediaBox().getWidth())
                    .isGreaterThan(merged.getPage(merged.getNumberOfPages() - 1)
                            .getMediaBox().getHeight());
        }
    }

    @Test
    void docxSingleUploadUsesServerConversionAndExactPageCount() throws Exception {
        Assumptions.assumeTrue(libreOfficeConverter.isAvailable(),
                "LibreOffice (soffice) is not installed; skipping office conversion test");
        AuthResponse owner = registerUser("lodocx@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "LO Docx Shop");
        byte[] docx = docx("Tap2Print conversion", "With a second line");
        QrSessionCreatedResponse session = createQrSession(owner, shop.id());
        PublicUploadCreatedResponse created = initiateUpload(qrToken(session),
                "lo-docx-" + UUID.randomUUID(),
                new PublicUploadRequest("resume.docx",
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        (long) docx.length,
                        new PrintOptionsRequest(1,
                                com.pulkit.tap2print.printing.ColorMode.BW, "A4", false, null),
                        null, null, null));
        storage.putFromUploadUrl(created.uploadUrl(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx);
        complete(created.jobId(), created.uploadToken());

        PrintingJob job = job(created.jobId());
        assertThat(job.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(job.getDocument().getContentType()).isEqualTo("application/pdf");
        assertThat(job.getDocument().getFilenameSanitized()).isEqualTo("resume.pdf");
        byte[] stored = storage.bytes(job.getDocument().getObjectKey());
        try (PDDocument pdf = PDDocument.load(stored)) {
            assertThat(pdf.getNumberOfPages()).isEqualTo(job.getDocument().getPageCount())
                    .isGreaterThanOrEqualTo(1);
        }
        assertThat(job.getAmountDueMinor())
                .isEqualTo(job.getDocument().getPageCount() * 200L);
    }

    @Test
    void corruptRtfIsRejectedGracefullyAndObjectDeleted() throws Exception {
        AuthResponse owner = registerUser("lobad@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "LO Bad Shop");
        String token = qrToken(createQrSession(owner, shop.id()));
        byte[] bytes = "not an rtf document".getBytes(StandardCharsets.UTF_8);
        PublicUploadCreatedResponse created = initiateUpload(token,
                "bad-rtf-" + UUID.randomUUID(),
                new PublicUploadRequest("bad.rtf", "application/rtf", (long) bytes.length,
                        new PrintOptionsRequest(1,
                                com.pulkit.tap2print.printing.ColorMode.BW, "A4", false, null),
                        null, null, null));
        String key = storage.keyFromUploadUrl(created.uploadUrl());
        storage.putFromUploadUrl(created.uploadUrl(), "application/rtf", bytes);

        mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                        .header("X-Upload-Token", created.uploadToken()))
                .andExpect(status().isBadRequest());
        assertThat(jobStatus(created.jobId())).isEqualTo(JobStatus.UPLOAD_FAILED);
        assertThat(storage.contains(key)).isFalse();
    }

    @Test
    void validRtfWithoutLibreOfficeFailsGracefully() throws Exception {
        Assumptions.assumeFalse(libreOfficeConverter.isAvailable(),
                "LibreOffice is installed; unavailable-path test is not applicable");
        AuthResponse owner = registerUser("lortf@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "LO Rtf Shop");
        String token = qrToken(createQrSession(owner, shop.id()));
        byte[] bytes = "{\\rtf1\\ansi Hello}".getBytes(StandardCharsets.US_ASCII);
        PublicUploadCreatedResponse created = initiateUpload(token,
                "rtf-" + UUID.randomUUID(),
                new PublicUploadRequest("note.rtf", "application/rtf", (long) bytes.length,
                        new PrintOptionsRequest(1,
                                com.pulkit.tap2print.printing.ColorMode.BW, "A4", false, null),
                        null, null, null));
        String key = storage.keyFromUploadUrl(created.uploadUrl());
        storage.putFromUploadUrl(created.uploadUrl(), "application/rtf", bytes);

        mockMvc.perform(post("/api/v1/public/uploads/{jobId}/complete", created.jobId())
                        .header("X-Upload-Token", created.uploadToken()))
                .andExpect(status().isBadRequest());
        assertThat(jobStatus(created.jobId())).isEqualTo(JobStatus.UPLOAD_FAILED);
        assertThat(storage.contains(key)).isFalse();
    }

    private byte[] pdfWithSizes(float width, float height) throws Exception {
        try (PDDocument document = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            document.addPage(new org.apache.pdfbox.pdmodel.PDPage(
                    new org.apache.pdfbox.pdmodel.common.PDRectangle(width, height)));
            document.save(out);
            return out.toByteArray();
        }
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
