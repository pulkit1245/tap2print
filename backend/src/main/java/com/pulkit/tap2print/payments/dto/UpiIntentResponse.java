package com.pulkit.tap2print.payments.dto;

public record UpiIntentResponse(
        String upiUri,
        long amountMinor,
        String currency,
        String upiId,
        String payeeName
) {}
