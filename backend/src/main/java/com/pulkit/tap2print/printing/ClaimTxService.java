package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.AttemptStatus;
import com.pulkit.tap2print.attempts.AttemptType;
import com.pulkit.tap2print.attempts.PrintAttempt;
import com.pulkit.tap2print.attempts.PrintAttemptRepository;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ClaimTxService {

    private final JobStateService jobStateService;
    private final PrintAttemptRepository attemptRepository;
    private final Clock clock;

    @Value("${app.printing.claim-lease-minutes:5}")
    private long claimLeaseMinutes;

    @Transactional
    public ClaimResponse claim(String jobId, String deviceId) {
        Instant now = Instant.now(clock);
        Instant leaseExpiresAt = now.plus(claimLeaseMinutes, ChronoUnit.MINUTES);
        String attemptId = UUID.randomUUID().toString();

        JobClaim claim = JobClaim.builder()
                .deviceId(deviceId)
                .attemptId(attemptId)
                .claimedAt(now)
                .leaseExpiresAt(leaseExpiresAt)
                .build();

        PrintingJob updated;
        try {
            updated = jobStateService.transition(jobId, JobStatus.QUEUED,
                    JobStatus.PRINTING, update -> update.set("claim", claim));
        } catch (ConflictException e) {
            throw new ConflictException("JOB_ALREADY_CLAIMED");
        }

        long attemptNumber = attemptRepository.countByJobId(jobId) + 1;
        PrintAttempt attempt = PrintAttempt.builder()
                .id(attemptId)
                .jobId(jobId)
                .shopId(updated.getShopId())
                .attemptNumber((int) attemptNumber)
                .type(AttemptType.ORIGINAL)
                .deviceId(deviceId)
                .status(AttemptStatus.IN_PROGRESS)
                .startedAt(now)
                .activeJobId(jobId)
                .build();

        try {
            attemptRepository.insert(attempt);
        } catch (DuplicateKeyException e) {
            throw new ConflictException("JOB_ALREADY_CLAIMED");
        }
        return new ClaimResponse(jobId, attemptId, leaseExpiresAt);
    }
}
