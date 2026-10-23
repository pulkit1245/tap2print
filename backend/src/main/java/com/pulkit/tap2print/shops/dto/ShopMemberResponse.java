package com.pulkit.tap2print.shops.dto;

import com.pulkit.tap2print.shops.MemberStatus;
import com.pulkit.tap2print.shops.ShopMemberRole;

import java.time.Instant;

public record ShopMemberResponse(
        String userId,
        ShopMemberRole role,
        MemberStatus status,
        Instant addedAt
) {}
