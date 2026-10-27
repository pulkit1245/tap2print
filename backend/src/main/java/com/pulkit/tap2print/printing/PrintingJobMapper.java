package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.printing.dto.JobDocumentResponse;
import com.pulkit.tap2print.printing.dto.JobOptionsResponse;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;

import java.time.Instant;

public final class PrintingJobMapper {

    private PrintingJobMapper() {
    }

    public static PrintingJobResponse toResponse(PrintingJob job, Instant now) {
        PrintOptions options = job.getOptions();
        JobDocument document = job.getDocument();
        boolean pickupLocked = job.getPickupLockedUntil() != null
                && job.getPickupLockedUntil().isAfter(now);
        return new PrintingJobResponse(
                job.getId(),
                job.getShopId(),
                job.getStatus(),
                job.getCreatedAt(),
                job.getUpdatedAt(),
                job.getExpiresAt(),
                job.getScheduledFor(),
                job.getSource(),
                job.getCustomerLabel(),
                options == null ? null : new JobOptionsResponse(
                        options.getCopies(),
                        options.getColor(),
                        options.getPaperSize(),
                        options.isDuplex(),
                        options.getPageRange()),
                document == null ? null : new JobDocumentResponse(
                        document.getFilenameSanitized(),
                        document.getContentType(),
                        document.getSizeBytes(),
                        document.getPageCount(),
                        document.getCloudStatus()),
                job.getPickupVerifiedAt(),
                pickupLocked,
                document == null ? null : document.getDeletedAt(),
                job.getVersion(),
                job.getPaymentMethod(),
                job.getPaymentStatus() == null ? PaymentStatus.UNPAID : job.getPaymentStatus(),
                job.getAmountDueMinor(),
                job.getPaymentReference(),
                job.getPaidAt());
    }
}
