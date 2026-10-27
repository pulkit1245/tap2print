package com.pulkit.tap2print.printing.dto;

import com.pulkit.tap2print.printing.ColorMode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record PrintOptionsRequest(
        @NotNull @Min(1) @Max(100) Integer copies,
        @NotNull ColorMode color,
        @NotBlank @Size(max = 20) String paperSize,
        @NotNull Boolean duplex,
        @Size(max = 200) String pageRange
) {}
