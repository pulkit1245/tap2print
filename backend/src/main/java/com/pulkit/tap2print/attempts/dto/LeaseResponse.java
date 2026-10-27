package com.pulkit.tap2print.attempts.dto;

import java.time.Instant;

public record LeaseResponse(
        String jobId,
        String attemptId,
        Instant leaseExpiresAt
) {}
