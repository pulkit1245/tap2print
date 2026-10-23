package com.pulkit.tap2print.audit;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditEventRepository auditEventRepository;
    private final Clock clock;

    /**
     * Persists a safe audit record. Callers must only pass opaque ids, enum names, and short
     * labels: never filenames, tokens, presigned URLs, pickup codes or file contents.
     */
    public void record(String shopId, String actorId, String deviceId, AuditEventType eventType,
                       Map<String, String> safeMetadata) {
        Map<String, String> metadata = new LinkedHashMap<>();
        if (safeMetadata != null) {
            safeMetadata.forEach((key, value) -> {
                if (key != null && value != null) {
                    metadata.put(key, value);
                }
            });
        }
        AuditEvent event = AuditEvent.builder()
                .id(UUID.randomUUID().toString())
                .shopId(shopId)
                .actorId(actorId)
                .deviceId(deviceId)
                .eventType(eventType)
                .timestamp(Instant.now(clock))
                .safeMetadata(metadata)
                .build();
        auditEventRepository.insert(event);
    }
}
