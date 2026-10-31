package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.audit.AuditEventType;
import com.pulkit.tap2print.audit.AuditService;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.Hashing;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.JobDocument;
import com.pulkit.tap2print.printing.JobStateService;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintOptions;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.payments.PaymentService;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.payments.UpiPaymentUri;
import com.pulkit.tap2print.printing.dto.JobOptionsResponse;
import com.pulkit.tap2print.publicapi.dto.PublicTimelineEntry;
import com.pulkit.tap2print.publicapi.dto.PublicTrackingResponse;
import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopRepository;
import com.pulkit.tap2print.storage.StorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class PublicTrackingService {

    private static final Set<JobStatus> CANCELLABLE = Set.of(
            JobStatus.UPLOADING, JobStatus.QUEUED, JobStatus.SCHEDULED, JobStatus.PRINT_FAILED);

    private final PrintingJobRepository jobRepository;
    private final ShopRepository shopRepository;
    private final JobStateService jobStateService;
    private final StorageService storageService;
    private final AuditService auditService;
    private final PaymentService paymentService;
    private final MongoTemplate mongoTemplate;
    private final Clock clock;

    public PublicTrackingResponse track(String trackingToken) {
        PrintingJob job = requireJob(trackingToken);
        Shop shop = shopRepository.findById(job.getShopId())
                .orElseThrow(() -> new NotFoundException("Shop not found"));
        Instant now = Instant.now(clock);
        JobStatus status = effectiveStatus(job, now);
        JobDocument document = job.getDocument();
        List<PublicTimelineEntry> timeline = job.getTimeline() == null || job.getTimeline().isEmpty()
                ? List.of(new PublicTimelineEntry(job.getStatus(), job.getCreatedAt()))
                : job.getTimeline().stream()
                        .map(event -> new PublicTimelineEntry(event.getStatus(), event.getAt()))
                        .toList();
        boolean upiEnabled = UpiPaymentUri.upiEnabled(shop);
        return new PublicTrackingResponse(
                status,
                timeline,
                job.getExpiresAt(),
                document == null ? null : document.getDeletedAt(),
                shop.getName(),
                toOptions(job.getOptions()),
                document == null ? 0 : document.getPageCount(),
                paymentService.amountDue(shop, job),
                job.getPaymentMethod(),
                job.getPaymentStatus() == null ? PaymentStatus.UNPAID : job.getPaymentStatus(),
                job.getPaymentReference(),
                job.getPaidAt(),
                upiEnabled,
                UpiPaymentUri.cashEnabled(shop),
                upiEnabled ? shop.getSettings().getUpiId().trim() : null,
                UpiPaymentUri.payeeName(shop));
    }

    public void deleteDocument(String trackingToken) {
        PrintingJob job = requireJob(trackingToken);
        if (job.getStatus() == JobStatus.PRINTING) {
            throw new ConflictException("Document cannot be deleted while printing");
        }
        JobDocument document = job.getDocument();
        if (document == null) {
            throw new NotFoundException("Document not found");
        }
        boolean alreadyDeleted = document.getCloudStatus() == CloudStatus.DELETED
                || document.getDeletedAt() != null;
        if (alreadyDeleted) {
            return;
        }

        Instant now = Instant.now(clock);
        JobStatus current = job.getStatus();
        if (CANCELLABLE.contains(current)) {
            try {
                jobStateService.transition(job.getId(), current, JobStatus.CANCELLED,
                        update -> clearDocument(update, now));
            } catch (ConflictException e) {
                PrintingJob latest = jobRepository.findById(job.getId())
                        .orElseThrow(() -> new NotFoundException("Job not found"));
                if (latest.getStatus() == JobStatus.PRINTING) {
                    throw new ConflictException("Document cannot be deleted while printing");
                }
                markDocumentDeleted(latest, now);
            }
        } else {
            markDocumentDeleted(job, now);
        }

        if (document.getObjectKey() != null) {
            try {
                storageService.delete(document.getObjectKey());
            } catch (RuntimeException ignored) {
                // Expiry cleanup retries the object deletion; never leak storage internals.
            }
        }
        auditService.record(job.getShopId(), null, null, AuditEventType.DELETE_NOW,
                Map.of("jobId", job.getId()));
    }

    private void markDocumentDeleted(PrintingJob job, Instant now) {
        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(job.getId())
                        .and("status").ne(JobStatus.PRINTING)),
                clearDocument(new Update().inc("version", 1), now),
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);
        if (updated == null) {
            throw new ConflictException("Document cannot be deleted while printing");
        }
    }

    private Update clearDocument(Update update, Instant now) {
        return update
                .set("document.cloudStatus", CloudStatus.DELETED)
                .set("document.deletedAt", now)
                .set("updatedAt", now);
    }

    private PrintingJob requireJob(String trackingToken) {
        if (trackingToken == null || trackingToken.isBlank()) {
            throw new NotFoundException("Job not found");
        }
        return jobRepository.findByTrackingTokenHash(Hashing.sha256Hex(trackingToken))
                .orElseThrow(() -> new NotFoundException("Job not found"));
    }

    private JobStatus effectiveStatus(PrintingJob job, Instant now) {
        JobStatus status = job.getStatus();
        if (job.getExpiresAt() != null && !job.getExpiresAt().isAfter(now)
                && status != JobStatus.PRINTED && status != JobStatus.CANCELLED
                && status != JobStatus.EXPIRED) {
            return JobStatus.EXPIRED;
        }
        return status;
    }

    private JobOptionsResponse toOptions(PrintOptions options) {
        if (options == null) {
            return null;
        }
        return new JobOptionsResponse(
                options.getCopies(),
                options.getColor(),
                options.getPaperSize(),
                options.isDuplex(),
                options.getPageRange());
    }
}
