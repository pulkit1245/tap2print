package com.pulkit.tap2print.attempts;

import com.pulkit.tap2print.attempts.dto.LeaseResponse;
import com.pulkit.tap2print.audit.AuditEventType;
import com.pulkit.tap2print.audit.AuditService;
import com.pulkit.tap2print.attempts.dto.PrintAttemptResponse;
import com.pulkit.tap2print.common.BadRequestException;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.GoneException;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.common.RetryExecutor;
import com.pulkit.tap2print.devices.DeviceAccessService;
import com.pulkit.tap2print.printing.JobService;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.receipts.ReceiptService;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.ShopAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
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
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PrintAttemptService {

    private final PrintAttemptRepository attemptRepository;
    private final AttemptTxService attemptTxService;
    private final JobService jobService;
    private final ShopAccessService shopAccessService;
    private final DeviceAccessService deviceAccessService;
    private final ReceiptService receiptService;
    private final MongoTemplate mongoTemplate;
    private final RetryExecutor retryExecutor;
    private final AuditService auditService;
    private final Clock clock;

    @Value("${app.printing.claim-lease-minutes:5}")
    private long leaseMinutes;

    @Value("${app.printing.max-lease-minutes:30}")
    private long maxLeaseMinutes;

    public ReceiptResponse complete(String attemptId, String userId, String printerLabel,
                                    String idempotencyKey) {
        PrintAttempt attempt = requireAttempt(attemptId);
        shopAccessService.requireMember(attempt.getShopId(), userId);
        deviceAccessService.requireUsable(attempt.getDeviceId(), userId, attempt.getShopId());
        String key = requireIdempotencyKey(idempotencyKey);

        ReceiptResponse receipt = retryExecutor.execute(() -> receiptService.toResponse(
                attemptTxService.complete(attemptId, printerLabel, key)));
        auditService.record(attempt.getShopId(), userId, attempt.getDeviceId(),
                AuditEventType.COMPLETE, Map.of(
                        "jobId", attempt.getJobId(),
                        "attemptId", attemptId,
                        "receiptId", receipt.id()));
        return receipt;
    }

    public PrintAttemptResponse fail(String attemptId, String userId, FailureReason reason,
                                     String note, boolean requeue) {
        PrintAttempt attempt = requireAttempt(attemptId);
        shopAccessService.requireMember(attempt.getShopId(), userId);
        deviceAccessService.requireUsable(attempt.getDeviceId(), userId, attempt.getShopId());

        PrintAttemptResponse response = retryExecutor.execute(() -> AttemptMapper.toResponse(
                attemptTxService.fail(attemptId, reason, note, requeue)));
        auditService.record(attempt.getShopId(), userId, attempt.getDeviceId(),
                AuditEventType.FAIL, Map.of(
                        "jobId", attempt.getJobId(),
                        "attemptId", attemptId,
                        "reason", reason.name()));
        return response;
    }

    public PrintAttemptResponse createReprint(String jobId, String userId, String deviceId,
                                              String idempotencyKey) {
        PrintingJob job = jobService.requireJob(jobId);
        shopAccessService.requireMember(job.getShopId(), userId);
        deviceAccessService.requireUsable(deviceId, userId, job.getShopId());
        String key = requireIdempotencyKey(idempotencyKey);

        if (job.getStatus() != JobStatus.PRINTED) {
            throw new ConflictException("Job is not printed");
        }
        if (job.getExpiresAt() != null && !job.getExpiresAt().isAfter(Instant.now(clock))) {
            throw new ConflictException("Job expired");
        }
        if (job.getDocument() == null
                || job.getDocument().getCloudStatus() == com.pulkit.tap2print.printing.CloudStatus.DELETED
                || job.getDocument().getDeletedAt() != null) {
            throw new GoneException("Document is no longer available");
        }

        Optional<PrintAttempt> existing =
                attemptRepository.findByJobIdAndIdempotencyKey(jobId, key);
        if (existing.isPresent()) {
            return AttemptMapper.toResponse(existing.get());
        }

        Instant now = Instant.now(clock);
        long attemptNumber = attemptRepository.countByJobId(jobId) + 1;
        PrintAttempt attempt = PrintAttempt.builder()
                .id(UUID.randomUUID().toString())
                .jobId(jobId)
                .shopId(job.getShopId())
                .attemptNumber((int) attemptNumber)
                .type(AttemptType.REPRINT)
                .deviceId(deviceId)
                .status(AttemptStatus.IN_PROGRESS)
                .startedAt(now)
                .idempotencyKey(key)
                .activeJobId(jobId)
                .build();

        try {
            PrintAttemptResponse created =
                    AttemptMapper.toResponse(attemptRepository.insert(attempt));
            auditService.record(job.getShopId(), userId, deviceId, AuditEventType.REPRINT,
                    Map.of("jobId", jobId, "attemptId", created.id()));
            return created;
        } catch (DuplicateKeyException e) {
            Optional<PrintAttempt> created =
                    attemptRepository.findByJobIdAndIdempotencyKey(jobId, key);
            if (created.isPresent()) {
                return AttemptMapper.toResponse(created.get());
            }
            throw new ConflictException("REPRINT_ALREADY_IN_PROGRESS");
        }
    }

    public LeaseResponse extendLease(String attemptId, String userId, String deviceId) {
        PrintAttempt attempt = requireAttempt(attemptId);
        shopAccessService.requireMember(attempt.getShopId(), userId);
        if (!deviceId.equals(attempt.getDeviceId())) {
            throw new ConflictException("Lease can only be extended by the claiming device");
        }
        deviceAccessService.requireUsable(deviceId, userId, attempt.getShopId());

        PrintingJob job = jobService.requireJob(attempt.getJobId());
        if (job.getStatus() != JobStatus.PRINTING || job.getClaim() == null
                || !attemptId.equals(job.getClaim().getAttemptId())) {
            throw new ConflictException("Attempt does not hold an active lease");
        }

        Instant now = Instant.now(clock);
        Instant hardLimit = job.getClaim().getClaimedAt().plus(maxLeaseMinutes,
                ChronoUnit.MINUTES);
        Instant candidate = now.plus(leaseMinutes, ChronoUnit.MINUTES);
        Instant newLease = candidate.isBefore(hardLimit) ? candidate : hardLimit;
        if (!newLease.isAfter(now)) {
            throw new ConflictException("LEASE_EXPIRED");
        }

        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(job.getId())
                        .and("status").is(JobStatus.PRINTING)
                        .and("claim.attemptId").is(attemptId)),
                new Update().set("claim.leaseExpiresAt", newLease)
                        .set("updatedAt", now)
                        .inc("version", 1),
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);
        if (updated == null) {
            throw new ConflictException("LEASE_EXPIRED");
        }
        return new LeaseResponse(job.getId(), attemptId, newLease);
    }

    private PrintAttempt requireAttempt(String attemptId) {
        return attemptRepository.findById(attemptId)
                .orElseThrow(() -> new NotFoundException("Attempt not found"));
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
}
