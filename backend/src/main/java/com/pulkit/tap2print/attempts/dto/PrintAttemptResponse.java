package com.pulkit.tap2print.attempts.dto;

import com.pulkit.tap2print.attempts.AttemptStatus;
import com.pulkit.tap2print.attempts.AttemptType;
import com.pulkit.tap2print.attempts.FailureReason;

import java.time.Instant;

public record PrintAttemptResponse(
        String id,
        String jobId,
        String shopId,
        int attemptNumber,
        AttemptType type,
        String deviceId,
        AttemptStatus status,
        String printerLabel,
        Instant startedAt,
        Instant endedAt,
        FailureReason failureReason,
        String failureNote
) {}
