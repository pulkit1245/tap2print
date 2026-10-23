package com.pulkit.tap2print.shops.dto;

import com.pulkit.tap2print.shops.SubscriptionStatus;

import java.time.Instant;
import java.util.List;

public record ShopResponse(
        String id,
        String name,
        String address,
        String phone,
        String timezone,
        ShopSettingsResponse settings,
        List<ShopMemberResponse> members,
        SubscriptionStatus subscriptionStatus,
        Instant createdAt,
        Instant updatedAt
) {}
