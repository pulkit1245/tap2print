package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.common.BadRequestException;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.printing.dto.CreateWalkInJobRequest;
import com.pulkit.tap2print.printing.dto.JobDocumentRequest;
import com.pulkit.tap2print.printing.dto.PickupVerificationResponse;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.receipts.PricingService;
import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopSettings;
import com.pulkit.tap2print.shops.ShopAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class JobService {

    private static final Set<JobStatus> CANCELLABLE =
            EnumSet.of(JobStatus.QUEUED, JobStatus.SCHEDULED, JobStatus.PRINT_FAILED);
    private static final long JOB_LIFETIME_HOURS = 24L;

    private final PrintingJobRepository jobRepository;
    private final ShopAccessService shopAccessService;
    private final JobStateService jobStateService;
    private final PickupCodeService pickupCodeService;
    private final PricingService pricingService;
    private final MongoTemplate mongoTemplate;
    private final JobCreationTxService jobCreationTxService;
    private final Clock clock;

    @Value("${app.printing.pickup-max-failures:5}")
    private int pickupMaxFailures;

    @Value("${app.printing.pickup-lock-minutes:15}")
    private long pickupLockMinutes;

    public WalkInJobCreatedResponse createWalkIn(String shopId, String userId,
                                                 String idempotencyKey,
                                                 CreateWalkInJobRequest req) {
        Shop shop = shopAccessService.requireMember(shopId, userId);
        String key = requireIdempotencyKey(idempotencyKey);

        PrintOptions options = toOptions(req.options());
        JobDocument document = toDocument(req.document());
        int pages = pricingService.pagesToPrint(options, document.getPageCount());
        ShopSettings settings = shop.getSettings() == null
                ? new ShopSettings() : shop.getSettings();
        long amountDueMinor = pricingService.amountMinor(settings, options, pages);
        validatePaperSize(shop, options.getPaperSize());

        Instant now = Instant.now(clock);
        String jobId = UUID.randomUUID().toString();
        String pickupCode = pickupCodeService.generateCode();

        PrintingJob job = PrintingJob.builder()
                .id(jobId)
                .shopId(shopId)
                .status(JobStatus.QUEUED)
                .createdAt(now)
                .updatedAt(now)
                .expiresAt(now.plus(JOB_LIFETIME_HOURS, ChronoUnit.HOURS))
                .idempotencyKey(key)
                .source(JobSource.WALK_IN)
                .customerLabel(trimToNull(req.customerLabel()))
                .options(options)
                .document(document)
                .pickupCodeHash(pickupCodeService.hash(jobId, pickupCode))
                .pickupFailedCount(0)
                .timeline(List.of(new JobStatusEvent(JobStatus.QUEUED, now)))
                .paymentStatus(PaymentStatus.UNPAID)
                .amountDueMinor(amountDueMinor)
                .version(0L)
                .build();

        try {
            job = jobCreationTxService.create(job, true);
        } catch (DuplicateKeyException e) {
            PrintingJob existing = jobRepository.findByShopIdAndIdempotencyKey(shopId, key)
                    .orElseThrow(() -> new ConflictException("Duplicate idempotency key"));
            return new WalkInJobCreatedResponse(
                    PrintingJobMapper.toResponse(existing, Instant.now(clock)), null);
        }

        return new WalkInJobCreatedResponse(
                PrintingJobMapper.toResponse(job, Instant.now(clock)), pickupCode);
    }

    public PageResponse<PrintingJobResponse> list(String shopId, String userId,
                                                  List<JobStatus> statuses, int page, int size) {
        shopAccessService.requireMember(shopId, userId);
        Pageable pageable = pageRequest(statuses, page, size);
        Page<PrintingJob> jobs;
        if (statuses == null || statuses.isEmpty()) {
            jobs = jobRepository.findByShopId(shopId, pageable);
        } else {
            jobs = jobRepository.findByShopIdAndStatusIn(shopId, statuses, pageable);
        }
        Instant now = Instant.now(clock);
        return PageResponse.of(jobs, job -> PrintingJobMapper.toResponse(job, now));
    }

    public PrintingJobResponse get(String jobId, String userId) {
        PrintingJob job = requireJobForMember(jobId, userId);
        return PrintingJobMapper.toResponse(job, Instant.now(clock));
    }

    public PrintingJobResponse cancel(String jobId, String userId) {
        PrintingJob job = requireJobForMember(jobId, userId);
        if (!CANCELLABLE.contains(job.getStatus())) {
            throw new ConflictException("Job cannot be cancelled from " + job.getStatus());
        }
        PrintingJob updated = jobStateService.transition(job.getId(), job.getStatus(),
                JobStatus.CANCELLED, update -> update.unset("claim"));
        return PrintingJobMapper.toResponse(updated, Instant.now(clock));
    }

    public PrintingJobResponse requeue(String jobId, String userId) {
        PrintingJob job = requireJobForMember(jobId, userId);
        if (job.getStatus() != JobStatus.PRINT_FAILED) {
            throw new ConflictException("Only PRINT_FAILED jobs can be requeued");
        }
        PrintingJob updated = jobStateService.transition(job.getId(), JobStatus.PRINT_FAILED,
                JobStatus.QUEUED, update -> update.unset("claim"));
        return PrintingJobMapper.toResponse(updated, Instant.now(clock));
    }

    public PickupVerificationResponse verifyPickup(String jobId, String userId, String code) {
        PrintingJob job = requireJobForMember(jobId, userId);
        Instant now = Instant.now(clock);

        if (job.getPickupLockedUntil() != null && job.getPickupLockedUntil().isAfter(now)) {
            throw new ConflictException("PICKUP_LOCKED");
        }
        if (job.getPickupCodeHash() == null) {
            throw new BadRequestException("Pickup verification is not available for this job");
        }

        if (pickupCodeService.matches(jobId, code, job.getPickupCodeHash())) {
            Update update = new Update()
                    .set("pickupVerifiedAt", now)
                    .set("pickupFailedCount", 0)
                    .set("pickupLockedUntil", null)
                    .set("updatedAt", now)
                    .inc("version", 1);
            PrintingJob updated = mongoTemplate.findAndModify(
                    Query.query(Criteria.where("_id").is(jobId)),
                    update,
                    FindAndModifyOptions.options().returnNew(true),
                    PrintingJob.class);
            return new PickupVerificationResponse(jobId, updated.getPickupVerifiedAt());
        }

        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(jobId)),
                new Update().inc("pickupFailedCount", 1)
                        .set("updatedAt", now)
                        .inc("version", 1),
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);

        if (updated != null && updated.getPickupFailedCount() >= pickupMaxFailures) {
            Instant lockedUntil = now.plus(pickupLockMinutes, ChronoUnit.MINUTES);
            mongoTemplate.updateFirst(
                    Query.query(Criteria.where("_id").is(jobId)),
                    new Update().set("pickupLockedUntil", lockedUntil)
                            .set("pickupFailedCount", 0)
                            .set("updatedAt", now)
                            .inc("version", 1),
                    PrintingJob.class);
            throw new ConflictException("PICKUP_LOCKED");
        }
        throw new BadRequestException("Invalid pickup code");
    }

    public PrintingJob requireJob(String jobId) {
        return jobRepository.findById(jobId)
                .orElseThrow(() -> new NotFoundException("Job not found"));
    }

    public PrintingJob requireJobForMember(String jobId, String userId) {
        PrintingJob job = requireJob(jobId);
        shopAccessService.requireMember(job.getShopId(), userId);
        return job;
    }

    private Pageable pageRequest(List<JobStatus> statuses, int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        boolean queueOnly = statuses != null && !statuses.isEmpty()
                && statuses.stream().allMatch(status ->
                        status == JobStatus.QUEUED || status == JobStatus.SCHEDULED);
        Sort.Direction direction = queueOnly ? Sort.Direction.ASC : Sort.Direction.DESC;
        return PageRequest.of(safePage, safeSize, Sort.by(direction, "createdAt"));
    }

    private PrintOptions toOptions(PrintOptionsRequest req) {
        return PrintOptions.builder()
                .copies(req.copies())
                .color(req.color())
                .paperSize(req.paperSize().trim())
                .duplex(req.duplex())
                .pageRange(trimToNull(req.pageRange()))
                .build();
    }

    private JobDocument toDocument(JobDocumentRequest req) {
        return JobDocument.builder()
                .filenameSanitized(sanitizeFilename(req.filename()))
                .contentType(req.contentType().trim())
                .sizeBytes(req.sizeBytes())
                .pageCount(req.pageCount())
                .checksumSha256(trimToNull(req.checksumSha256()))
                .objectKey(null)
                .cloudStatus(CloudStatus.NONE)
                .build();
    }

    private void validatePaperSize(Shop shop, String paperSize) {
        List<String> supported = shop.getSettings() == null
                ? null
                : shop.getSettings().getSupportedPaperSizes();
        if (supported != null && !supported.isEmpty()
                && supported.stream().noneMatch(size -> size.equalsIgnoreCase(paperSize))) {
            throw new BadRequestException("Unsupported paper size");
        }
    }

    private String requireIdempotencyKey(String idempotencyKey) {
        if (!StringUtils.hasText(idempotencyKey)) {
            throw new BadRequestException("Idempotency-Key header is required");
        }
        String key = idempotencyKey.trim();
        if (key.length() > 200) {
            throw new BadRequestException("Idempotency-Key is too long");
        }
        return key;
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
        if (value.length() > 200) {
            value = value.substring(value.length() - 200);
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
}
