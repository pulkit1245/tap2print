package com.pulkit.tap2print.attempts;

import com.pulkit.tap2print.attempts.dto.PrintAttemptResponse;

public final class AttemptMapper {

    private AttemptMapper() {
    }

    public static PrintAttemptResponse toResponse(PrintAttempt attempt) {
        return new PrintAttemptResponse(
                attempt.getId(),
                attempt.getJobId(),
                attempt.getShopId(),
                attempt.getAttemptNumber(),
                attempt.getType(),
                attempt.getDeviceId(),
                attempt.getStatus(),
                attempt.getPrinterLabel(),
                attempt.getStartedAt(),
                attempt.getEndedAt(),
                attempt.getFailureReason(),
                attempt.getFailureNote());
    }
}
