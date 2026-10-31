package com.pulkit.tap2print.payments.dto;

import com.pulkit.tap2print.payments.PaymentMethod;
import jakarta.validation.constraints.NotNull;

public record SelectPaymentMethodRequest(@NotNull PaymentMethod method) {
}
