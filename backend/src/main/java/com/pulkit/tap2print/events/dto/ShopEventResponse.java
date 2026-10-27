package com.pulkit.tap2print.events.dto;

import com.pulkit.tap2print.events.ShopEventType;

import java.time.Instant;

public record ShopEventResponse(
        String id,
        String shopId,
        long seq,
        ShopEventType type,
        String jobId,
        Instant createdAt
) {}
