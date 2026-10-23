package com.pulkit.tap2print.audit;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.Map;

@Document(collection = "audit_events")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AuditEvent {

    @Id
    private String id;

    private String shopId;

    private String actorId;

    private String deviceId;

    private AuditEventType eventType;

    private Instant timestamp;

    private Map<String, String> safeMetadata;
}
