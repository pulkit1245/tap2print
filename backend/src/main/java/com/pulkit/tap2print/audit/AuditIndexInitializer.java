package com.pulkit.tap2print.audit;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class AuditIndexInitializer {

    private final MongoTemplate mongoTemplate;

    @PostConstruct
    public void initialize() {
        var audit = mongoTemplate.indexOps(AuditEvent.class);
        audit.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("timestamp", Sort.Direction.DESC)
                .named("audit_events_shop_timestamp"));
        audit.ensureIndex(new Index()
                .on("eventType", Sort.Direction.ASC)
                .on("timestamp", Sort.Direction.DESC)
                .named("audit_events_type_timestamp"));
        audit.ensureIndex(new Index()
                .on("actorId", Sort.Direction.ASC)
                .on("timestamp", Sort.Direction.DESC)
                .named("audit_events_actor_timestamp"));
        audit.ensureIndex(new Index()
                .on("deviceId", Sort.Direction.ASC)
                .on("timestamp", Sort.Direction.DESC)
                .named("audit_events_device_timestamp"));
    }
}
