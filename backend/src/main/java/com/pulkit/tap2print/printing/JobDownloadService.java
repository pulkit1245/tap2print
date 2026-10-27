package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.common.GoneException;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.devices.DeviceAccessService;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationResponse;
import com.pulkit.tap2print.shops.ShopAccessService;
import com.pulkit.tap2print.storage.StorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class JobDownloadService {

    private final PrintingJobRepository jobRepository;
    private final ShopAccessService shopAccessService;
    private final DeviceAccessService deviceAccessService;
    private final StorageService storageService;
    private final Clock clock;

    @Value("${app.download.url-minutes:2}")
    private long downloadUrlMinutes;

    public DownloadAuthorizationResponse authorize(String jobId, String userId, String deviceId) {
        PrintingJob job = jobRepository.findById(jobId)
                .orElseThrow(() -> new NotFoundException("Job not found"));
        shopAccessService.requireMember(job.getShopId(), userId);
        deviceAccessService.requireUsable(deviceId, userId, job.getShopId());

        Instant now = Instant.now(clock);
        JobDocument document = job.getDocument();
        if (job.getStatus() == JobStatus.EXPIRED || job.getStatus() == JobStatus.CANCELLED
                || job.getExpiresAt() == null || !job.getExpiresAt().isAfter(now)
                || document == null || document.getObjectKey() == null
                || document.getCloudStatus() == CloudStatus.DELETED
                || document.getDeletedAt() != null) {
            throw new GoneException("Document is no longer available");
        }

        Duration ttl = Duration.ofMinutes(Math.min(Math.max(downloadUrlMinutes, 1), 2));
        String url = storageService.createDownloadUrl(document.getObjectKey(), ttl).toString();
        return new DownloadAuthorizationResponse(
                url,
                document.getSizeBytes(),
                document.getChecksumSha256(),
                now.plus(ttl));
    }
}
