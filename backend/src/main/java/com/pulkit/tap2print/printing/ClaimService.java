package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.audit.AuditEventType;
import com.pulkit.tap2print.audit.AuditService;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.GoneException;
import com.pulkit.tap2print.common.RetryExecutor;
import com.pulkit.tap2print.devices.DeviceAccessService;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.shops.ShopAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ClaimService {

    private final JobService jobService;
    private final ClaimTxService claimTxService;
    private final ShopAccessService shopAccessService;
    private final DeviceAccessService deviceAccessService;
    private final RetryExecutor retryExecutor;
    private final AuditService auditService;
    private final Clock clock;

    public ClaimResponse claim(String jobId, String userId, String deviceId) {
        PrintingJob job = jobService.requireJob(jobId);
        shopAccessService.requireMember(job.getShopId(), userId);
        deviceAccessService.requireUsable(deviceId, userId, job.getShopId());

        if (job.getExpiresAt() != null && !job.getExpiresAt().isAfter(Instant.now(clock))) {
            throw new ConflictException("Job expired");
        }
        if (job.getDocument() == null
                || job.getDocument().getCloudStatus() == CloudStatus.DELETED
                || job.getDocument().getDeletedAt() != null) {
            throw new GoneException("Document is no longer available");
        }
        ClaimResponse response = retryExecutor.execute(
                () -> claimTxService.claim(jobId, deviceId));
        auditService.record(job.getShopId(), userId, deviceId, AuditEventType.CLAIM,
                Map.of("jobId", jobId, "attemptId", response.attemptId()));
        return response;
    }
}
