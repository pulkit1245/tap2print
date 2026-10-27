package com.pulkit.tap2print.printing.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record VerifyPickupRequest(
        @NotBlank @Pattern(regexp = "\\d{6}", message = "must be exactly 6 digits") String code
) {}
