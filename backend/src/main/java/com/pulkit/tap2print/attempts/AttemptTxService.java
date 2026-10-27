package com.pulkit.tap2print.attempts;

import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.common.RetryableOperationException;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.printing.JobStateService;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.receipts.PricingService;
import com.pulkit.tap2print.receipts.Receipt;
import com.pulkit.tap2print.receipts.ReceiptNumberService;
import com.pulkit.tap2print.receipts.ReceiptRepository;
import com.pulkit.tap2print.receipts.ReceiptType;
import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class AttemptTxService {

    private final PrintAttemptRepository attemptRepository;
    private final PrintingJobRepository jobRepository;
    private final JobStateService jobStateService;
    private final ReceiptRepository receiptRepository;
    private final ReceiptNumberService receiptNumberService;
    private final PricingService pricingService;
    private final ShopRepository shopRepository;
    private final MongoTemplate mongoTemplate;
    private final Clock clock;

    @Transactional
    public Receipt complete(String attemptId, String printerLabel, String idempotencyKey) {
        PrintAttempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new NotFoundException("Attempt not found"));

        if (attempt.getStatus() == AttemptStatus.COMPLETED) {
            return existingReceipt(attemptId);
        }
        if (attempt.getStatus() != AttemptStatus.IN_PROGRESS) {
            throw new ConflictException("Attempt is not in progress");
        }

        Instant now = Instant.now(clock);
        PrintAttempt updated;
        try {
            updated = mongoTemplate.findAndModify(
                    Query.query(Criteria.where("_id").is(attemptId)
                            .and("status").is(AttemptStatus.IN_PROGRESS)),
                    new Update()
                            .set("status", AttemptStatus.COMPLETED)
                            .set("printerLabel", printerLabel)
                            .set("idempotencyKey", idempotencyKey)
                            .set("endedAt", now)
                            .set("activeJobId", null),
                    FindAndModifyOptions.options().returnNew(true),
                    PrintAttempt.class);
        } catch (DuplicateKeyException e) {
            throw new ConflictException("Idempotency key already used for this job");
        }

        if (updated == null) {
            PrintAttempt current = attemptRepository.findById(attemptId)
                    .orElseThrow(() -> new NotFoundException("Attempt not found"));
            if (current.getStatus() == AttemptStatus.COMPLETED) {
                return existingReceipt(attemptId);
            }
            throw new ConflictException("Attempt is not in progress");
        }

        PrintingJob job = jobRepository.findById(attempt.getJobId())
                .orElseThrow(() -> new NotFoundException("Job not found"));

        if (attempt.getType() == AttemptType.ORIGINAL) {
            if (job.getStatus() == JobStatus.PRINTING) {
                job = jobStateService.transition(job.getId(), JobStatus.PRINTING,
                        JobStatus.PRINTED, update -> update.unset("claim"));
            } else if (job.getStatus() != JobStatus.PRINTED) {
                throw new ConflictException("Job is not printable from " + job.getStatus());
            }
        }

        return createReceipt(job, updated);
    }

    @Transactional
    public PrintAttempt fail(String attemptId, FailureReason reason, String note,
                             boolean requeue) {
        PrintAttempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new NotFoundException("Attempt not found"));
        if (attempt.getStatus() == AttemptStatus.FAILED) {
            return attempt;
        }
        if (attempt.getStatus() != AttemptStatus.IN_PROGRESS) {
            throw new ConflictException("Attempt is not in progress");
        }

        Instant now = Instant.now(clock);
        PrintAttempt updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(attemptId)
                        .and("status").is(AttemptStatus.IN_PROGRESS)),
                new Update()
                        .set("status", AttemptStatus.FAILED)
                        .set("failureReason", reason)
                        .set("failureNote", note)
                        .set("endedAt", now)
                        .set("activeJobId", null),
                FindAndModifyOptions.options().returnNew(true),
                PrintAttempt.class);

        if (updated == null) {
            PrintAttempt current = attemptRepository.findById(attemptId)
                    .orElseThrow(() -> new NotFoundException("Attempt not found"));
            if (current.getStatus() == AttemptStatus.FAILED) {
                return current;
            }
            throw new ConflictException("Attempt is not in progress");
        }

        if (attempt.getType() == AttemptType.ORIGINAL) {
            PrintingJob job = jobRepository.findById(attempt.getJobId())
                    .orElseThrow(() -> new NotFoundException("Job not found"));
            if (job.getStatus() == JobStatus.PRINTING) {
                job = jobStateService.transition(job.getId(), JobStatus.PRINTING,
                        JobStatus.PRINT_FAILED, update -> update.unset("claim"));
            } else if (job.getStatus() != JobStatus.PRINT_FAILED) {
                throw new ConflictException("Job cannot fail from " + job.getStatus());
            }
            if (requeue) {
                jobStateService.transition(job.getId(), JobStatus.PRINT_FAILED,
                        JobStatus.QUEUED, update -> update.unset("claim"));
            }
        }
        return updated;
    }

    private Receipt existingReceipt(String attemptId) {
        return receiptRepository.findByPrintAttemptId(attemptId)
                .orElseThrow(() -> new RetryableOperationException("Receipt is not visible yet"));
    }

    private Receipt createReceipt(PrintingJob job, PrintAttempt attempt) {
        Shop shop = shopRepository.findById(job.getShopId())
                .orElseThrow(() -> new NotFoundException("Shop not found"));

        int pages = pricingService.pagesToPrint(job.getOptions(),
                job.getDocument().getPageCount());
        long amount = pricingService.amountMinor(shop.getSettings(), job.getOptions(), pages);

        ReceiptType type = attempt.getType() == AttemptType.ORIGINAL
                ? ReceiptType.ORIGINAL : ReceiptType.REPRINT;
        String originalReceiptId = null;
        if (type == ReceiptType.REPRINT) {
            originalReceiptId = receiptRepository
                    .findFirstByJobIdAndTypeOrderByIssuedAtAsc(job.getId(), ReceiptType.ORIGINAL)
                    .map(Receipt::getId)
                    .orElse(null);
        }

        Receipt receipt = Receipt.builder()
                .receiptNumber(receiptNumberService.next(job.getShopId()))
                .shopId(job.getShopId())
                .jobId(job.getId())
                .printAttemptId(attempt.getId())
                .originalReceiptId(originalReceiptId)
                .type(type)
                .pages(pages)
                .copies(job.getOptions().getCopies())
                .color(job.getOptions().getColor())
                .duplex(job.getOptions().isDuplex())
                .amountMinor(amount)
                .currency("INR")
                .issuedAt(Instant.now(clock))
                .paymentMethod(job.getPaymentMethod())
                .paymentStatus(job.getPaymentStatus() == null
                        ? PaymentStatus.UNPAID : job.getPaymentStatus())
                .amountDueMinor(amount)
                .paymentReference(job.getPaymentReference())
                .paidAt(job.getPaidAt())
                .build();

        try {
            return receiptRepository.insert(receipt);
        } catch (DuplicateKeyException e) {
            return receiptRepository.findByPrintAttemptId(attempt.getId())
                    .orElseThrow(() -> new RetryableOperationException(
                            "Receipt is not visible yet"));
        }
    }
}
