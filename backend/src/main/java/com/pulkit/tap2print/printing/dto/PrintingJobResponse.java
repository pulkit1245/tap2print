package com.pulkit.tap2print.printing.dto;

import com.pulkit.tap2print.payments.PaymentMethod;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.printing.JobSource;
import com.pulkit.tap2print.printing.JobStatus;

import java.time.Instant;

public record PrintingJobResponse(
        String id,
        String shopId,
        JobStatus status,
        Instant createdAt,
        Instant updatedAt,
        Instant expiresAt,
        Instant scheduledFor,
        JobSource source,
        String customerLabel,
        JobOptionsResponse options,
        JobDocumentResponse document,
        Instant pickupVerifiedAt,
        boolean pickupLocked,
        Instant documentDeletedAt,
        Long version,
        PaymentMethod paymentMethod,
        PaymentStatus paymentStatus,
        long amountDueMinor,
        String paymentReference,
        Instant paidAt
) {}
