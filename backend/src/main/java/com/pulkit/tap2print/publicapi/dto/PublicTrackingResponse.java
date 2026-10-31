package com.pulkit.tap2print.publicapi.dto;

import com.pulkit.tap2print.payments.PaymentMethod;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.dto.JobOptionsResponse;

import java.time.Instant;
import java.util.List;

public record PublicTrackingResponse(
        JobStatus status,
        List<PublicTimelineEntry> timeline,
        Instant expiresAt,
        Instant documentDeletedAt,
        String shopName,
        JobOptionsResponse options,
        int pageCount,
        long amountDueMinor,
        PaymentMethod paymentMethod,
        PaymentStatus paymentStatus,
        String paymentReference,
        Instant paidAt,
        boolean upiEnabled,
        boolean cashEnabled,
        String upiId,
        String upiPayeeName
) {}
