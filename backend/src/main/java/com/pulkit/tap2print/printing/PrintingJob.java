package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.payments.PaymentMethod;
import com.pulkit.tap2print.payments.PaymentStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

@Document(collection = "printing_jobs")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PrintingJob {

    @Id
    private String id;

    private String shopId;

    private JobStatus status;

    private Instant createdAt;

    private Instant updatedAt;

    private Instant expiresAt;

    private Instant scheduledFor;

    private String idempotencyKey;

    private JobSource source;

    private String customerLabel;

    private PrintOptions options;

    private JobDocument document;

    private JobClaim claim;

    private String pickupCodeHash;

    private int pickupFailedCount;

    private Instant pickupLockedUntil;

    private Instant pickupVerifiedAt;

    private String uploadTokenHash;

    private String trackingTokenHash;

    private List<JobStatusEvent> timeline;

    private PaymentMethod paymentMethod;

    private PaymentStatus paymentStatus;

    private long amountDueMinor;

    private String paymentReference;

    private Instant paidAt;

    private List<JobUploadPart> uploadParts;

    @Version
    private Long version;
}
