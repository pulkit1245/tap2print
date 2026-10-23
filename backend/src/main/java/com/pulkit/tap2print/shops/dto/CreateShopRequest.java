package com.pulkit.tap2print.shops.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateShopRequest(
        @NotBlank @Size(max = 120) String name,
        @Size(max = 250) String address,
        @Size(max = 30) String phone,
        @Size(max = 60) String timezone
) {}
