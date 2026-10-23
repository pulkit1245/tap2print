package com.pulkit.tap2print.auth.dto;

public record AuthResponse(
        String accessToken,
        String refreshToken,
        String tokenType,        // always "Bearer"
        long expiresInSeconds,
        UserSummary user
) {}
