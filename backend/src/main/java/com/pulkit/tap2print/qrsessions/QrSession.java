package com.pulkit.tap2print.qrsessions;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "qr_sessions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class QrSession {

    @Id
    private String id;

    @Indexed
    private String shopId;

    @Indexed(unique = true)
    private String tokenHash;

    private String createdBy;

    private Instant createdAt;

    @Indexed(expireAfter = "0s")
    private Instant expiresAt;

    private QrSessionStatus status;

    private int uploadCount;

    private int maxUploads;
}
