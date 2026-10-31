package com.pulkit.tap2print.payments.dto;

import com.pulkit.tap2print.payments.PaymentMethod;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record MarkPaidRequest(
        @NotNull PaymentMethod method,
        @Size(max = 64) String reference
) {}
