package com.pulkit.tap2print.attempts;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "print_attempts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PrintAttempt {

    @Id
    private String id;

    private String jobId;

    private String shopId;

    private int attemptNumber;

    private AttemptType type;

    private String deviceId;

    private AttemptStatus status;

    private String printerLabel;

    private Instant startedAt;

    private Instant endedAt;

    private FailureReason failureReason;

    private String failureNote;

    private String idempotencyKey;

    private String activeJobId;
}
