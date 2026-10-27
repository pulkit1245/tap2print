package com.pulkit.tap2print.attempts.dto;

import jakarta.validation.constraints.Size;

public record CompleteAttemptRequest(
        @Size(max = 120) String printerLabel
) {}
