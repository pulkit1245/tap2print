package com.pulkit.tap2print.attempts.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ReprintRequest(
        @NotBlank @Size(max = 64) String deviceId
) {}
