package com.pulkit.tap2print.receipts;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "receipt_counters")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class ReceiptCounter {

    @Id
    private String id;

    private long seq;
}
