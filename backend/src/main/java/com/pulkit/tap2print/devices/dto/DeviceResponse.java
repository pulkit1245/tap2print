package com.pulkit.tap2print.devices.dto;

import com.pulkit.tap2print.devices.Platform;

import java.time.Instant;

public record DeviceResponse(
        String id,
        String shopId,
        String userId,
        Platform platform,
        String name,
        String pushToken,
        Instant lastSeenAt,
        Instant createdAt,
        Instant revokedAt
) {}
