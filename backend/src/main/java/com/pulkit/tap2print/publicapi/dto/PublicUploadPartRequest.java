package com.pulkit.tap2print.publicapi.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record PublicUploadPartRequest(
        @NotBlank @Size(max = 255) String filename,
        @NotBlank @Size(max = 120) String contentType,
        @NotNull @Min(1) Long sizeBytes
) {
}
