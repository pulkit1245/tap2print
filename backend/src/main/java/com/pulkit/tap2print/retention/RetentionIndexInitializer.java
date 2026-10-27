package com.pulkit.tap2print.retention;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class RetentionIndexInitializer {

    private final MongoTemplate mongoTemplate;

    @PostConstruct
    public void initialize() {
        var tasks = mongoTemplate.indexOps(CleanupTask.class);
        tasks.ensureIndex(new Index()
                .on("resourceType", Sort.Direction.ASC)
                .on("resourceId", Sort.Direction.ASC)
                .named("cleanup_tasks_resource_unique")
                .unique());
        tasks.ensureIndex(new Index()
                .on("status", Sort.Direction.ASC)
                .on("dueAt", Sort.Direction.ASC)
                .on("lockedUntil", Sort.Direction.ASC)
                .named("cleanup_tasks_claim"));
    }
}
