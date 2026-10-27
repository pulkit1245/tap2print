package com.pulkit.tap2print.printing.dto;

import java.time.Instant;

public record ClaimResponse(
        String jobId,
        String attemptId,
        Instant leaseExpiresAt
) {}
