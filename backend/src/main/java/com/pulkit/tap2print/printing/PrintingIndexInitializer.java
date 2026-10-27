package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.PrintAttempt;
import com.pulkit.tap2print.receipts.Receipt;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.bson.Document;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class PrintingIndexInitializer {

    private final MongoTemplate mongoTemplate;

    @PostConstruct
    public void initialize() {
        var jobs = mongoTemplate.indexOps(PrintingJob.class);
        jobs.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("status", Sort.Direction.ASC)
                .on("createdAt", Sort.Direction.ASC)
                .named("printing_jobs_shop_status_created"));
        jobs.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("createdAt", Sort.Direction.ASC)
                .named("printing_jobs_shop_created"));
        jobs.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("idempotencyKey", Sort.Direction.ASC)
                .named("printing_jobs_shop_idempotency_unique")
                .unique()
                .partial(() -> Document.parse("{'idempotencyKey': {'$type': 'string'}}")));
        jobs.ensureIndex(new Index()
                .on("expiresAt", Sort.Direction.ASC)
                .named("printing_jobs_expires_at"));
        jobs.ensureIndex(new Index()
                .on("status", Sort.Direction.ASC)
                .on("scheduledFor", Sort.Direction.ASC)
                .named("printing_jobs_status_scheduled_for"));
        jobs.ensureIndex(new Index()
                .on("status", Sort.Direction.ASC)
                .on("claim.leaseExpiresAt", Sort.Direction.ASC)
                .named("printing_jobs_status_lease"));
        jobs.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("paymentStatus", Sort.Direction.ASC)
                .on("createdAt", Sort.Direction.DESC)
                .named("printing_jobs_shop_payment_created"));
        jobs.ensureIndex(new Index()
                .on("trackingTokenHash", Sort.Direction.ASC)
                .named("printing_jobs_tracking_token_unique")
                .unique()
                .partial(() -> Document.parse("{'trackingTokenHash': {'$type': 'string'}}")));

        var attempts = mongoTemplate.indexOps(PrintAttempt.class);
        attempts.ensureIndex(new Index()
                .on("activeJobId", Sort.Direction.ASC)
                .named("print_attempts_active_job_unique")
                .unique()
                .partial(() -> Document.parse("{'activeJobId': {'$type': 'string'}}")));
        attempts.ensureIndex(new Index()
                .on("jobId", Sort.Direction.ASC)
                .on("idempotencyKey", Sort.Direction.ASC)
                .named("print_attempts_job_idempotency_unique")
                .unique()
                .partial(() -> Document.parse("{'idempotencyKey': {'$type': 'string'}}")));
        attempts.ensureIndex(new Index()
                .on("jobId", Sort.Direction.ASC)
                .named("print_attempts_job"));

        var receipts = mongoTemplate.indexOps(Receipt.class);
        receipts.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("receiptNumber", Sort.Direction.ASC)
                .named("receipts_shop_number_unique")
                .unique());
        receipts.ensureIndex(new Index()
                .on("printAttemptId", Sort.Direction.ASC)
                .named("receipts_attempt_unique")
                .unique());
        receipts.ensureIndex(new Index()
                .on("jobId", Sort.Direction.ASC)
                .on("issuedAt", Sort.Direction.ASC)
                .named("receipts_job_issued"));
        receipts.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("issuedAt", Sort.Direction.ASC)
                .named("receipts_shop_issued"));
    }
}
