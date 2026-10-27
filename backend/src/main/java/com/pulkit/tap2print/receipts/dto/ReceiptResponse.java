package com.pulkit.tap2print.receipts.dto;

import com.pulkit.tap2print.payments.PaymentMethod;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.printing.ColorMode;
import com.pulkit.tap2print.receipts.ReceiptType;

import java.time.Instant;

public record ReceiptResponse(
        String id,
        String receiptNumber,
        String shopId,
        String shopName,
        String jobId,
        String printAttemptId,
        String originalReceiptId,
        ReceiptType type,
        int pages,
        int copies,
        ColorMode color,
        boolean duplex,
        long amountMinor,
        String currency,
        Instant issuedAt,
        Instant documentDeletedAt,
        String upiUri,
        PaymentMethod paymentMethod,
        PaymentStatus paymentStatus,
        long amountDueMinor,
        String paymentReference,
        Instant paidAt
) {}
