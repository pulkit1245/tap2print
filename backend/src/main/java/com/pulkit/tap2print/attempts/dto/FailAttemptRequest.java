package com.pulkit.tap2print.attempts.dto;

import com.pulkit.tap2print.attempts.FailureReason;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record FailAttemptRequest(
        @NotNull FailureReason reason,
        @Size(max = 500) String note,
        boolean requeue
) {}
