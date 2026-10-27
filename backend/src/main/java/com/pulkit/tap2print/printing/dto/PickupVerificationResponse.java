package com.pulkit.tap2print.printing.dto;

import java.time.Instant;

public record PickupVerificationResponse(
        String jobId,
        Instant pickupVerifiedAt
) {}
