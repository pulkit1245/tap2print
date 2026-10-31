package com.pulkit.tap2print.publicapi.dto;

import java.time.Instant;

public record PublicUploadCompleteResponse(
        String trackingToken,
        String pickupCode,
        Instant expiresAt
) {}
