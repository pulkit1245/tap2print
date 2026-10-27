package com.pulkit.tap2print.printing.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DownloadAuthorizationRequest(
        @NotBlank @Size(max = 64) String deviceId
) {}
