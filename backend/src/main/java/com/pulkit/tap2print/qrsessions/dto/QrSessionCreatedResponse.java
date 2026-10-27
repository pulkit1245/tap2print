package com.pulkit.tap2print.qrsessions.dto;

import java.time.Instant;

public record QrSessionCreatedResponse(String sessionId, String url, Instant expiresAt) {
}
