package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.common.BadRequestException;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.ForbiddenException;
import com.pulkit.tap2print.common.GoneException;
import com.pulkit.tap2print.common.Hashing;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.ColorMode;
import com.pulkit.tap2print.printing.JobCreationTxService;
import com.pulkit.tap2print.printing.JobDocument;
import com.pulkit.tap2print.printing.JobSource;
import com.pulkit.tap2print.printing.JobStateService;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.JobStatusEvent;
import com.pulkit.tap2print.printing.JobUploadPart;
import com.pulkit.tap2print.printing.PickupCodeService;
import com.pulkit.tap2print.printing.PrintOptions;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.printing.TrackingTokenService;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCompleteResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadPartRequest;
import com.pulkit.tap2print.publicapi.dto.PublicUploadRequest;
import com.pulkit.tap2print.qrsessions.QrSession;
import com.pulkit.tap2print.qrsessions.QrSessionService;
import com.pulkit.tap2print.receipts.PricingService;
import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopRepository;
import com.pulkit.tap2print.shops.ShopSettings;
import com.pulkit.tap2print.storage.StorageService;
import com.pulkit.tap2print.storage.StoredObject;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PublicUploadService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int TOKEN_BYTES = 32;
    private static final long JOB_LIFETIME_HOURS = 24L;
    private static final int MAX_PARTS = 20;
    private static final Set<JobStatus> COMPLETED_STATUSES = Set.of(
            JobStatus.QUEUED, JobStatus.SCHEDULED, JobStatus.PRINTING,
            JobStatus.PRINTED, JobStatus.PRINT_FAILED);

    private final QrSessionService qrSessionService;
    private final ShopRepository shopRepository;
    private final PrintingJobRepository jobRepository;
    private final JobStateService jobStateService;
    private final PickupCodeService pickupCodeService;
    private final TrackingTokenService trackingTokenService;
    private final PricingService pricingService;
    private final StorageService storageService;
    private final JobCreationTxService jobCreationTxService;
    private final DocumentConversionService documentConversionService;
    private final Clock clock;

    @Value("${app.upload.url-minutes:5}")
    private long uploadUrlMinutes;

    public PublicUploadCreatedResponse initiate(String token, String idempotencyKey,
                                                PublicUploadRequest req) {
        QrSession session = qrSessionService.requireActive(token);
        Shop shop = shopRepository.findById(session.getShopId())
                .orElseThrow(() -> new NotFoundException("Shop not found"));
        String key = requireIdempotencyKey(idempotencyKey);
        String contentType = validateRequest(shop, req);
        ShopSettings settings = shop.getSettings() == null
                ? new ShopSettings() : shop.getSettings();
        long maxBytes = maxBytes(settings);
        List<ValidatedPart> parts = validateParts(req.parts(), maxBytes);
        boolean combined = !parts.isEmpty();

        PrintingJob existing = jobRepository
                .findByShopIdAndIdempotencyKey(shop.getId(), key)
                .orElse(null);
        if (existing != null) {
            return refreshExisting(existing, shop);
        }

        QrSession consumed = qrSessionService.consumeUpload(token);
        Instant now = Instant.now(clock);
        String jobId = UUID.randomUUID().toString();
        String objectKey = jobObjectKey(shop.getId(), jobId);
        String uploadToken = randomToken();
        Duration uploadTtl = uploadTtl();

        List<URI> partUrls = new ArrayList<>();
        List<JobUploadPart> storedParts = new ArrayList<>();
        if (combined) {
            for (int index = 0; index < parts.size(); index++) {
                ValidatedPart part = parts.get(index);
                String partKey = partObjectKey(shop.getId(), jobId, index);
                partUrls.add(storageService.createUploadUrl(
                        partKey, part.contentType(), uploadTtl));
                storedParts.add(JobUploadPart.builder()
                        .objectKey(partKey)
                        .filenameSanitized(sanitizeFilename(part.filename()))
                        .contentType(part.contentType())
                        .sizeBytes(part.sizeBytes())
                        .build());
            }
        }
        URI uploadUrl = combined
                ? partUrls.get(0)
                : storageService.createUploadUrl(objectKey, contentType, uploadTtl);
        long declaredSize = combined
                ? parts.stream().mapToLong(ValidatedPart::sizeBytes).sum()
                : req.sizeBytes();

        PrintingJob job = PrintingJob.builder()
                .id(jobId)
                .shopId(shop.getId())
                .status(JobStatus.UPLOADING)
                .createdAt(now)
                .updatedAt(now)
                .expiresAt(now.plus(JOB_LIFETIME_HOURS, ChronoUnit.HOURS))
                .scheduledFor(req.scheduledFor())
                .idempotencyKey(key)
                .source(JobSource.CUSTOMER_QR)
                .customerLabel(trimToNull(req.customerLabel()))
                .options(toOptions(req.options()))
                .document(JobDocument.builder()
                        .filenameSanitized(sanitizeFilename(req.filename()))
                        .contentType(combined ? DocumentConversionService.PDF : contentType)
                        .sizeBytes(declaredSize)
                        .pageCount(0)
                        .objectKey(objectKey)
                        .cloudStatus(CloudStatus.NONE)
                        .build())
                .uploadParts(combined ? storedParts : null)
                .uploadTokenHash(Hashing.sha256Hex(uploadToken))
                .timeline(List.of(new JobStatusEvent(JobStatus.UPLOADING, now)))
                .paymentStatus(PaymentStatus.UNPAID)
                .amountDueMinor(0L)
                .version(0L)
                .build();

        try {
            job = jobCreationTxService.create(job, false);
        } catch (DuplicateKeyException e) {
            qrSessionService.releaseUpload(consumed.getId());
            PrintingJob concurrent = jobRepository
                    .findByShopIdAndIdempotencyKey(shop.getId(), key)
                    .orElseThrow(() -> new ConflictException("Duplicate upload request"));
            return refreshExisting(concurrent, shop);
        }

        return new PublicUploadCreatedResponse(job.getId(), uploadUrl.toString(),
                uploadToken, uploadTtl.toSeconds(),
                combined ? partUploads(partUrls, uploadTtl) : null);
    }

    public PublicUploadCompleteResponse complete(String jobId, String uploadToken) {
        PrintingJob job = jobRepository.findById(jobId)
                .orElseThrow(() -> new NotFoundException("Job not found"));
        if (job.getUploadTokenHash() == null || uploadToken == null
                || !Hashing.constantTimeEquals(Hashing.sha256Hex(uploadToken),
                        job.getUploadTokenHash())) {
            throw new ForbiddenException("Invalid upload token");
        }

        Instant now = Instant.now(clock);
        if (job.getStatus() != JobStatus.UPLOADING) {
            if (COMPLETED_STATUSES.contains(job.getStatus())) {
                return idempotentResponse(job);
            }
            if (job.getStatus() == JobStatus.UPLOAD_FAILED) {
                throw new ConflictException("Upload has failed");
            }
            throw new GoneException("Upload is no longer available");
        }
        if (job.getExpiresAt() != null && !job.getExpiresAt().isAfter(now)) {
            fail(job, now, "Upload has expired");
        }

        JobDocument document = job.getDocument();
        if (document == null || document.getObjectKey() == null) {
            fail(job, now, "Uploaded document is missing");
        }
        String objectKey = document.getObjectKey();

        Shop shop = shopRepository.findById(job.getShopId())
                .orElseThrow(() -> new NotFoundException("Shop not found"));
        ShopSettings settings = shop.getSettings() == null
                ? new ShopSettings() : shop.getSettings();
        long maxBytes = maxBytes(settings);

        if (job.getUploadParts() != null && !job.getUploadParts().isEmpty()) {
            return completeCombined(job, settings, maxBytes, objectKey, now);
        }

        StoredObject stored;
        try {
            stored = storageService.head(objectKey);
        } catch (RuntimeException e) {
            fail(job, now, "Uploaded document could not be read");
            return null;
        }
        if (stored.sizeBytes() > maxBytes) {
            fail(job, now, "File exceeds the shop size limit");
        }
        byte[] raw;
        try (InputStream input = storageService.openStream(objectKey)) {
            raw = readBounded(input, maxBytes);
        } catch (IOException | RuntimeException e) {
            fail(job, now, "Uploaded document could not be read");
            return null;
        }

        if (stored.sizeBytes() != document.getSizeBytes()
                || raw.length != document.getSizeBytes()) {
            fail(job, now, "Uploaded file size does not match the declared size");
        }

        String contentType = DocumentConversionService.normalizeContentType(
                document.getContentType());
        if (contentType == null || !DocumentConversionService.isSupported(contentType)) {
            fail(job, now, "Unsupported file type");
        }

        DocumentConversionService.ConvertedDocument converted;
        try {
            converted = documentConversionService.convert(
                    raw, contentType, settings.getMaxPagesPerJob());
        } catch (BadRequestException e) {
            fail(job, now, e.getMessage());
            return null;
        }
        byte[] printable = converted.bytes();
        boolean replaced = !DocumentConversionService.PDF.equals(contentType);
        if (replaced) {
            try {
                storageService.put(objectKey, printable, DocumentConversionService.PDF);
            } catch (RuntimeException e) {
                fail(job, now, "Uploaded document could not be prepared");
                return null;
            }
        }

        int pageCount = converted.pageCount();
        if (pageCount < 1) {
            fail(job, now, "Document has no pages");
        }
        if (pageCount > settings.getMaxPagesPerJob()) {
            fail(job, now, "Document exceeds the shop page limit");
        }
        long amountDueMinor = 0L;
        if (job.getOptions() != null) {
            try {
                int pagesToPrint = pricingService.pagesToPrint(job.getOptions(), pageCount);
                amountDueMinor = pricingService.amountMinor(
                        settings, job.getOptions(), pagesToPrint);
            } catch (BadRequestException e) {
                fail(job, now, e.getMessage());
            }
        }

        return finishCompletion(job, printable, pageCount, replaced, false,
                amountDueMinor, now);
    }

    private PublicUploadCompleteResponse completeCombined(PrintingJob job, ShopSettings settings,
                                                         long maxBytes, String objectKey,
                                                         Instant now) {
        List<JobUploadPart> parts = job.getUploadParts();
        try {
            if (parts.size() > MAX_PARTS) {
                throw new BadRequestException("Too many files in this job");
            }
            List<byte[]> convertedPdfs = new ArrayList<>();
            for (JobUploadPart part : parts) {
                if (part.getObjectKey() == null || part.getSizeBytes() < 1) {
                    throw new BadRequestException("Uploaded document is missing");
                }
                StoredObject stored;
                try {
                    stored = storageService.head(part.getObjectKey());
                } catch (RuntimeException e) {
                    throw new BadRequestException("Uploaded document could not be read");
                }
                if (stored.sizeBytes() > maxBytes) {
                    throw new BadRequestException("File exceeds the shop size limit");
                }
                byte[] raw;
                try (InputStream input = storageService.openStream(part.getObjectKey())) {
                    raw = readBounded(input, maxBytes);
                } catch (IOException | RuntimeException e) {
                    throw new BadRequestException("Uploaded document could not be read");
                }
                if (stored.sizeBytes() != part.getSizeBytes()
                        || raw.length != part.getSizeBytes()) {
                    throw new BadRequestException(
                            "Uploaded file size does not match the declared size");
                }
                String contentType = DocumentConversionService.normalizeContentType(
                        part.getContentType());
                if (contentType == null || !DocumentConversionService.isSupported(contentType)) {
                    throw new BadRequestException("Unsupported file type");
                }
                DocumentConversionService.ConvertedDocument converted =
                        documentConversionService.convert(
                                raw, contentType, settings.getMaxPagesPerJob());
                convertedPdfs.add(converted.bytes());
            }

            DocumentConversionService.ConvertedDocument merged;
            try {
                merged = documentConversionService.mergePdfs(
                        convertedPdfs, settings.getMaxPagesPerJob());
            } catch (BadRequestException e) {
                throw e;
            }
            int pageCount = merged.pageCount();
            if (pageCount < 1) {
                throw new BadRequestException("Document has no pages");
            }
            if (pageCount > settings.getMaxPagesPerJob()) {
                throw new BadRequestException("Document exceeds the shop page limit");
            }
            if (merged.bytes().length > maxBytes) {
                throw new BadRequestException("File exceeds the shop size limit");
            }
            long amountDueMinor = 0L;
            if (job.getOptions() != null) {
                int pagesToPrint = pricingService.pagesToPrint(
                        job.getOptions(), pageCount);
                amountDueMinor = pricingService.amountMinor(
                        settings, job.getOptions(), pagesToPrint);
            }
            try {
                storageService.put(objectKey, merged.bytes(), DocumentConversionService.PDF);
            } catch (RuntimeException e) {
                throw new BadRequestException("Uploaded document could not be prepared");
            }
            deletePartObjects(parts);
            return finishCompletion(job, merged.bytes(), pageCount, true, true,
                    amountDueMinor, now);
        } catch (BadRequestException e) {
            fail(job, now, e.getMessage());
            return null;
        }
    }

    private PublicUploadCompleteResponse finishCompletion(PrintingJob job, byte[] printable,
                                                          int pageCount, boolean replaced,
                                                          boolean combined, long amountDueMinor,
                                                          Instant now) {
        String checksum = Hashing.sha256Hex(printable);
        String trackingToken = trackingTokenService.derive(job.getId());
        String pickupCode = pickupCodeService.deriveCode(job.getId());
        Instant expiresAt = now.plus(JOB_LIFETIME_HOURS, ChronoUnit.HOURS);
        JobStatus target = job.getScheduledFor() != null
                && job.getScheduledFor().isAfter(now)
                ? JobStatus.SCHEDULED : JobStatus.QUEUED;
        JobDocument document = job.getDocument();

        PrintingJob completed;
        try {
            completed = jobStateService.transition(
                    job.getId(), JobStatus.UPLOADING, target, update -> {
                        update.set("document.pageCount", pageCount)
                                .set("document.checksumSha256", checksum)
                                .set("document.contentType", DocumentConversionService.PDF)
                                .set("document.filenameSanitized",
                                        replaced ? pdfFilename(document.getFilenameSanitized())
                                                : document.getFilenameSanitized())
                                .set("document.sizeBytes", (long) printable.length)
                                .set("document.cloudStatus", CloudStatus.UPLOADED)
                                .set("document.deletedAt", null)
                                .set("amountDueMinor", amountDueMinor)
                                .set("expiresAt", expiresAt)
                                .set("pickupCodeHash",
                                        pickupCodeService.hash(job.getId(), pickupCode))
                                .set("pickupFailedCount", 0)
                                .set("trackingTokenHash",
                                        trackingTokenService.hash(trackingToken));
                        if (combined) {
                            update.unset("uploadParts");
                        }
                    });
        } catch (ConflictException e) {
            PrintingJob current = jobRepository.findById(job.getId())
                    .orElseThrow(() -> new NotFoundException("Job not found"));
            if (COMPLETED_STATUSES.contains(current.getStatus())) {
                return idempotentResponse(current);
            }
            throw e;
        }
        return new PublicUploadCompleteResponse(trackingToken, pickupCode,
                completed.getExpiresAt());
    }

    private PublicUploadCreatedResponse refreshExisting(PrintingJob job, Shop shop) {
        if (job.getStatus() != JobStatus.UPLOADING) {
            throw new ConflictException("Upload already completed");
        }
        String uploadToken = randomToken();
        job.setUploadTokenHash(Hashing.sha256Hex(uploadToken));
        job.setUpdatedAt(Instant.now(clock));
        PrintingJob saved = jobRepository.save(job);
        Duration uploadTtl = uploadTtl();
        if (saved.getUploadParts() != null && !saved.getUploadParts().isEmpty()) {
            List<URI> urls = new ArrayList<>();
            for (JobUploadPart part : saved.getUploadParts()) {
                urls.add(storageService.createUploadUrl(part.getObjectKey(),
                        part.getContentType(), uploadTtl));
            }
            return new PublicUploadCreatedResponse(saved.getId(), urls.get(0).toString(),
                    uploadToken, uploadTtl.toSeconds(), partUploads(urls, uploadTtl));
        }
        String contentType = saved.getDocument().getContentType() == null
                ? DocumentConversionService.PDF : saved.getDocument().getContentType();
        URI uploadUrl = storageService.createUploadUrl(saved.getDocument().getObjectKey(),
                contentType, uploadTtl);
        return new PublicUploadCreatedResponse(saved.getId(), uploadUrl.toString(),
                uploadToken, uploadTtl.toSeconds());
    }

    private List<PublicUploadCreatedResponse.PublicUploadPartUpload> partUploads(
            List<URI> urls, Duration ttl) {
        List<PublicUploadCreatedResponse.PublicUploadPartUpload> uploads = new ArrayList<>();
        for (int index = 0; index < urls.size(); index++) {
            uploads.add(new PublicUploadCreatedResponse.PublicUploadPartUpload(
                    index, urls.get(index).toString(), ttl.toSeconds()));
        }
        return uploads;
    }

    private PublicUploadCompleteResponse idempotentResponse(PrintingJob job) {
        return new PublicUploadCompleteResponse(
                trackingTokenService.derive(job.getId()),
                pickupCodeService.deriveCode(job.getId()),
                job.getExpiresAt());
    }

    private void deletePartObjects(List<JobUploadPart> parts) {
        if (parts == null) {
            return;
        }
        for (JobUploadPart part : parts) {
            if (part.getObjectKey() == null) {
                continue;
            }
            try {
                storageService.delete(part.getObjectKey());
            } catch (RuntimeException ignored) {
                // Best effort cleanup of raw uploaded parts after merge.
            }
        }
    }

    private void fail(PrintingJob job, Instant now, String message) {
        if (job.getDocument() != null && job.getDocument().getObjectKey() != null) {
            try {
                storageService.delete(job.getDocument().getObjectKey());
            } catch (RuntimeException ignored) {
                // The cleanup job still sees the failed job; never leak storage internals.
            }
        }
        deletePartObjects(job.getUploadParts());
        try {
            jobStateService.transition(job.getId(), JobStatus.UPLOADING, JobStatus.UPLOAD_FAILED,
                    update -> update
                            .set("document.cloudStatus", CloudStatus.DELETED)
                            .set("document.deletedAt", now));
        } catch (ConflictException ignored) {
            // A concurrent completion won; the caller will observe its own validation failure.
        }
        throw new BadRequestException(message);
    }

    private String validateRequest(Shop shop, PublicUploadRequest req) {
        String contentType = DocumentConversionService.normalizeContentType(req.contentType());
        if (contentType == null || !DocumentConversionService.isSupported(contentType)) {
            throw new BadRequestException("Unsupported file type");
        }
        ShopSettings settings = shop.getSettings() == null
                ? new ShopSettings() : shop.getSettings();
        if (req.sizeBytes() > maxBytes(settings)) {
            throw new BadRequestException("File exceeds the shop size limit");
        }
        validatePaperSize(settings, req.options().paperSize());
        return contentType;
    }

    private List<ValidatedPart> validateParts(List<PublicUploadPartRequest> parts,
                                              long maxBytes) {
        if (parts == null || parts.isEmpty()) {
            return List.of();
        }
        if (parts.size() > MAX_PARTS) {
            throw new BadRequestException("Too many files in this job");
        }
        List<ValidatedPart> validated = new ArrayList<>();
        long total = 0L;
        for (PublicUploadPartRequest part : parts) {
            if (part == null || part.sizeBytes() == null || part.sizeBytes() < 1) {
                throw new BadRequestException("Uploaded document is empty");
            }
            String contentType = DocumentConversionService.normalizeContentType(
                    part.contentType());
            if (contentType == null || !DocumentConversionService.isSupported(contentType)) {
                throw new BadRequestException("Unsupported file type");
            }
            if (part.sizeBytes() > maxBytes) {
                throw new BadRequestException("File exceeds the shop size limit");
            }
            total += part.sizeBytes();
            if (total > maxBytes) {
                throw new BadRequestException("File exceeds the shop size limit");
            }
            validated.add(new ValidatedPart(part.filename().trim(), contentType,
                    part.sizeBytes()));
        }
        return validated;
    }

    private long maxBytes(ShopSettings settings) {
        return (long) settings.getMaxFileSizeMb() * 1024L * 1024L;
    }

    private byte[] readBounded(InputStream input, long maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        long total = 0;
        int read;
        while ((read = input.read(buffer)) != -1) {
            total += read;
            if (total > maxBytes) {
                throw new IOException("Upload exceeds the shop size limit");
            }
            out.write(buffer, 0, read);
        }
        return out.toByteArray();
    }

    private void validatePaperSize(ShopSettings settings, String paperSize) {
        List<String> supported = settings.getSupportedPaperSizes();
        if (supported != null && !supported.isEmpty()
                && supported.stream().noneMatch(size -> size.equalsIgnoreCase(paperSize))) {
            throw new BadRequestException("Unsupported paper size");
        }
    }

    private PrintOptions toOptions(PrintOptionsRequest req) {
        return PrintOptions.builder()
                .copies(req.copies())
                .color(req.color() == null ? ColorMode.BW : req.color())
                .paperSize(req.paperSize().trim())
                .duplex(req.duplex())
                .pageRange(trimToNull(req.pageRange()))
                .build();
    }

    private String requireIdempotencyKey(String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new BadRequestException("Idempotency-Key header is required");
        }
        String key = idempotencyKey.trim();
        if (key.length() > 200) {
            throw new BadRequestException("Idempotency-Key is too long");
        }
        return key;
    }

    private String jobObjectKey(String shopId, String jobId) {
        return "shops/" + shopId + "/jobs/" + jobId + "/" + UUID.randomUUID() + ".bin";
    }

    private String partObjectKey(String shopId, String jobId, int index) {
        return "shops/" + shopId + "/jobs/" + jobId + "/" + UUID.randomUUID()
                + "-part-" + index + ".bin";
    }

    private String randomToken() {
        byte[] raw = new byte[TOKEN_BYTES];
        SECURE_RANDOM.nextBytes(raw);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    }

    private Duration uploadTtl() {
        long minutes = Math.min(Math.max(uploadUrlMinutes, 1), 5);
        return Duration.ofMinutes(minutes);
    }

    private String pdfFilename(String filename) {
        String value = filename == null || filename.isBlank() ? "document" : filename;
        int dot = value.lastIndexOf('.');
        if (dot > 0) {
            value = value.substring(0, dot);
        }
        String candidate = value + ".pdf";
        return sanitizeFilename(candidate);
    }

    private String sanitizeFilename(String filename) {
        String value = filename.replace('\\', '/');
        int slash = value.lastIndexOf('/');
        if (slash >= 0) {
            value = value.substring(slash + 1);
        }
        value = value.replaceAll("\\p{Cntrl}", "").trim();
        if (value.isEmpty()) {
            value = "document.pdf";
        }
        if (value.length() > 100) {
            value = value.substring(value.length() - 100);
        }
        return value;
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private record ValidatedPart(String filename, String contentType, long sizeBytes) {
    }
}
