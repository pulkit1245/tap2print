package com.pulkit.tap2print.printing.dto;

import java.time.Instant;

public record DownloadAuthorizationResponse(
        String url,
        long sizeBytes,
        String checksumSha256,
        Instant expiresAt
) {}
