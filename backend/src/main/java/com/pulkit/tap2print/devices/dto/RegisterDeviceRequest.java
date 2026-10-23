package com.pulkit.tap2print.devices.dto;

import com.pulkit.tap2print.devices.Platform;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RegisterDeviceRequest(
        @NotNull Platform platform,
        @NotBlank @Size(max = 120) String name,
        @Size(max = 500) String pushToken
) {}
