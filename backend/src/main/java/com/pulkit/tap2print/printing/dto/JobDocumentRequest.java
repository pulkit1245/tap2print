package com.pulkit.tap2print.printing.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record JobDocumentRequest(
        @NotBlank @Size(max = 255) String filename,
        @NotBlank @Size(max = 120) String contentType,
        @NotNull @Min(0) Long sizeBytes,
        @NotNull @Min(1) Integer pageCount,
        @Size(max = 128) String checksumSha256
) {}
