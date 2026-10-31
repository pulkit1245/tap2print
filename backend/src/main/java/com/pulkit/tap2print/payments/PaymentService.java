package com.pulkit.tap2print.payments;

import com.pulkit.tap2print.audit.AuditEventType;
import com.pulkit.tap2print.audit.AuditService;
import com.pulkit.tap2print.common.BadRequestException;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.Hashing;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.events.ShopEventService;
import com.pulkit.tap2print.events.ShopEventType;
import com.pulkit.tap2print.payments.dto.MarkPaidRequest;
import com.pulkit.tap2print.payments.dto.UpiIntentResponse;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobMapper;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;
import com.pulkit.tap2print.receipts.PricingService;
import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopAccessService;
import com.pulkit.tap2print.shops.ShopRepository;
import com.pulkit.tap2print.shops.ShopSettings;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class PaymentService {

    private static final Set<JobStatus> PAYABLE_STATUSES = Set.of(
            JobStatus.QUEUED,
            JobStatus.SCHEDULED,
            JobStatus.PRINTING,
            JobStatus.PRINTED,
            JobStatus.PRINT_FAILED);

    private final PrintingJobRepository jobRepository;
    private final ShopRepository shopRepository;
    private final ShopAccessService shopAccessService;
    private final PricingService pricingService;
    private final MongoTemplate mongoTemplate;
    private final ShopEventService shopEventService;
    private final AuditService auditService;
    private final Clock clock;

    public long amountDue(Shop shop, PrintingJob job) {
        if (job == null) {
            return 0L;
        }
        if (job.getOptions() == null || job.getDocument() == null
                || job.getDocument().getPageCount() < 1) {
            return job.getAmountDueMinor();
        }
        ShopSettings settings = shop == null || shop.getSettings() == null
                ? new ShopSettings() : shop.getSettings();
        int pages = pricingService.pagesToPrint(
                job.getOptions(), job.getDocument().getPageCount());
        return pricingService.amountMinor(settings, job.getOptions(), pages);
    }

    public PaymentStatus statusOf(PrintingJob job) {
        if (job == null || job.getPaymentStatus() == null) {
            return PaymentStatus.UNPAID;
        }
        return job.getPaymentStatus();
    }

    public void selectMethod(String trackingToken, PaymentMethod method) {
        if (method == null) {
            throw new BadRequestException("Payment method is required");
        }
        PrintingJob job = requireJobByTrackingToken(trackingToken);
        Shop shop = requireShop(job.getShopId());
        if (statusOf(job) == PaymentStatus.PAID) {
            return;
        }
        requirePayable(job);
        if (method == PaymentMethod.CASH && !UpiPaymentUri.cashEnabled(shop)) {
            throw new BadRequestException("Cash payment is not accepted by this shop");
        }
        if (method == PaymentMethod.UPI && !UpiPaymentUri.upiEnabled(shop)) {
            throw new BadRequestException("UPI payment is not available for this shop");
        }

        Instant now = Instant.now(clock);
        PaymentStatus nextStatus = method == PaymentMethod.CASH
                ? PaymentStatus.UNPAID : statusOf(job);
        Update update = new Update()
                .set("paymentMethod", method)
                .set("paymentStatus", nextStatus)
                .set("updatedAt", now)
                .inc("version", 1);
        if (method == PaymentMethod.CASH) {
            update.unset("paymentReference");
        }
        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(job.getId())
                        .and("paymentStatus").ne(PaymentStatus.PAID)),
                update,
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);
        if (updated == null) {
            return;
        }
        shopEventService.record(job.getShopId(), ShopEventType.PAYMENT_UPDATED, job.getId());
        auditService.record(job.getShopId(), null, null, AuditEventType.PAYMENT_METHOD,
                Map.of("jobId", job.getId(), "method", method.name()));
    }

    public UpiIntentResponse upiIntent(String trackingToken) {
        PrintingJob job = requireJobByTrackingToken(trackingToken);
        Shop shop = requireShop(job.getShopId());
        requirePayable(job);
        if (!UpiPaymentUri.upiEnabled(shop)) {
            throw new BadRequestException("UPI payment is not available for this shop");
        }
        if (statusOf(job) != PaymentStatus.PAID && job.getPaymentMethod() != PaymentMethod.UPI) {
            Instant now = Instant.now(clock);
            PrintingJob updated = mongoTemplate.findAndModify(
                    Query.query(Criteria.where("_id").is(job.getId())
                            .and("paymentStatus").ne(PaymentStatus.PAID)),
                    new Update().set("paymentMethod", PaymentMethod.UPI)
                            .set("updatedAt", now)
                            .inc("version", 1),
                    FindAndModifyOptions.options().returnNew(true),
                    PrintingJob.class);
            if (updated != null) {
                shopEventService.record(job.getShopId(), ShopEventType.PAYMENT_UPDATED,
                        job.getId());
                auditService.record(job.getShopId(), null, null,
                        AuditEventType.PAYMENT_METHOD,
                        Map.of("jobId", job.getId(), "method", PaymentMethod.UPI.name()));
            }
        }
        long amount = amountDue(shop, job);
        String note = "Order " + job.getId().substring(0, Math.min(8, job.getId().length()));
        String uri = UpiPaymentUri.build(shop, amount, note);
        return new UpiIntentResponse(
                uri,
                amount,
                "INR",
                shop.getSettings().getUpiId().trim(),
                UpiPaymentUri.payeeName(shop));
    }

    public void submitUpi(String trackingToken, String reference) {
        PrintingJob job = requireJobByTrackingToken(trackingToken);
        Shop shop = requireShop(job.getShopId());
        if (statusOf(job) == PaymentStatus.PAID) {
            return;
        }
        requirePayable(job);
        if (!UpiPaymentUri.upiEnabled(shop)) {
            throw new BadRequestException("UPI payment is not available for this shop");
        }
        Instant now = Instant.now(clock);
        Update update = new Update()
                .set("paymentMethod", PaymentMethod.UPI)
                .set("paymentStatus", PaymentStatus.PENDING_VERIFICATION)
                .set("updatedAt", now)
                .inc("version", 1);
        String trimmed = trimToNull(reference);
        if (trimmed != null) {
            if (trimmed.length() > 64) {
                throw new BadRequestException("Payment reference is too long");
            }
            update.set("paymentReference", trimmed);
        }
        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(job.getId())
                        .and("paymentStatus").ne(PaymentStatus.PAID)),
                update,
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);
        if (updated == null) {
            return;
        }
        shopEventService.record(job.getShopId(), ShopEventType.PAYMENT_UPDATED, job.getId());
        auditService.record(job.getShopId(), null, null, AuditEventType.PAYMENT_SUBMITTED,
                Map.of("jobId", job.getId()));
    }

    public PrintingJobResponse markPaid(String jobId, String userId, MarkPaidRequest req) {
        PrintingJob job = requireJobForMember(jobId, userId);
        Shop shop = requireShop(job.getShopId());
        Instant now = Instant.now(clock);
        long amount = amountDue(shop, job);
        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(jobId)),
                new Update()
                        .set("paymentMethod", req.method())
                        .set("paymentStatus", PaymentStatus.PAID)
                        .set("paymentReference", trimToNull(req.reference()))
                        .set("paidAt", now)
                        .set("amountDueMinor", amount)
                        .set("updatedAt", now)
                        .inc("version", 1),
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);
        if (updated == null) {
            throw new NotFoundException("Job not found");
        }
        shopEventService.record(job.getShopId(), ShopEventType.PAYMENT_UPDATED, jobId);
        auditService.record(job.getShopId(), userId, null, AuditEventType.PAYMENT_MARK_PAID,
                Map.of("jobId", jobId, "method", req.method().name()));
        return PrintingJobMapper.toResponse(updated, now);
    }

    public PrintingJobResponse reset(String jobId, String userId) {
        PrintingJob job = requireJobForMember(jobId, userId);
        Instant now = Instant.now(clock);
        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(jobId)),
                new Update()
                        .set("paymentStatus", PaymentStatus.UNPAID)
                        .set("updatedAt", now)
                        .unset("paymentMethod")
                        .unset("paymentReference")
                        .unset("paidAt")
                        .inc("version", 1),
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);
        if (updated == null) {
            throw new NotFoundException("Job not found");
        }
        shopEventService.record(job.getShopId(), ShopEventType.PAYMENT_UPDATED, jobId);
        auditService.record(job.getShopId(), userId, null, AuditEventType.PAYMENT_RESET,
                Map.of("jobId", jobId));
        return PrintingJobMapper.toResponse(updated, now);
    }

    private PrintingJob requireJobByTrackingToken(String trackingToken) {
        if (trackingToken == null || trackingToken.isBlank()) {
            throw new NotFoundException("Job not found");
        }
        return jobRepository.findByTrackingTokenHash(Hashing.sha256Hex(trackingToken))
                .orElseThrow(() -> new NotFoundException("Job not found"));
    }

    private PrintingJob requireJobForMember(String jobId, String userId) {
        PrintingJob job = jobRepository.findById(jobId)
                .orElseThrow(() -> new NotFoundException("Job not found"));
        shopAccessService.requireMember(job.getShopId(), userId);
        return job;
    }

    private Shop requireShop(String shopId) {
        return shopRepository.findById(shopId)
                .orElseThrow(() -> new NotFoundException("Shop not found"));
    }

    private void requirePayable(PrintingJob job) {
        if (job.getStatus() == null || !PAYABLE_STATUSES.contains(job.getStatus())) {
            throw new ConflictException("Payment is not available for this job status");
        }
    }

    private String trimToNull(String value) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        return value.trim();
    }
}
