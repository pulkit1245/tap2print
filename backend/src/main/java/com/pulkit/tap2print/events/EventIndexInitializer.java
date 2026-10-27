package com.pulkit.tap2print.events;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;

@Component
@RequiredArgsConstructor
public class EventIndexInitializer {

    private final MongoTemplate mongoTemplate;

    @PostConstruct
    public void initialize() {
        var events = mongoTemplate.indexOps(ShopEvent.class);
        events.ensureIndex(new Index()
                .on("shopId", Sort.Direction.ASC)
                .on("seq", Sort.Direction.ASC)
                .named("shop_events_shop_seq_unique")
                .unique());
        events.ensureIndex(new Index()
                .on("createdAt", Sort.Direction.ASC)
                .named("shop_events_created_ttl")
                .expire(48, TimeUnit.HOURS));
    }
}
