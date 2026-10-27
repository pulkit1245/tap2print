package com.pulkit.tap2print.receipts;

import com.pulkit.tap2print.payments.PaymentMethod;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.printing.ColorMode;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "receipts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Receipt {

    @Id
    private String id;

    private String receiptNumber;

    private String shopId;

    private String jobId;

    private String printAttemptId;

    private String originalReceiptId;

    private ReceiptType type;

    private int pages;

    private int copies;

    private ColorMode color;

    private boolean duplex;

    private long amountMinor;

    private String currency;

    private Instant issuedAt;

    private PaymentMethod paymentMethod;

    private PaymentStatus paymentStatus;

    private long amountDueMinor;

    private String paymentReference;

    private Instant paidAt;
}
