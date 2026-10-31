package com.pulkit.tap2print.publicapi.dto;

import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public record PublicUploadRequest(
        @NotBlank @Size(max = 255) String filename,
        @NotBlank @Size(max = 120) String contentType,
        @NotNull @Min(1) Long sizeBytes,
        @NotNull @Valid PrintOptionsRequest options,
        Instant scheduledFor,
        @Size(max = 60) String customerLabel,
        @Size(max = 20) List<@NotNull @Valid PublicUploadPartRequest> parts
) {
    public PublicUploadRequest(
            String filename,
            String contentType,
            Long sizeBytes,
            PrintOptionsRequest options,
            Instant scheduledFor,
            String customerLabel
    ) {
        this(filename, contentType, sizeBytes, options, scheduledFor, customerLabel, null);
    }
}
