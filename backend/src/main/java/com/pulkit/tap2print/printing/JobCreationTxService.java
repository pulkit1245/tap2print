package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.events.ShopEventService;
import com.pulkit.tap2print.events.ShopEventType;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class JobCreationTxService {

    private final MongoTemplate mongoTemplate;
    private final ShopEventService shopEventService;

    /**
     * Inserts a job and its creation event(s) atomically. Callers handle a duplicate idempotency
     * key outside this transaction so the retry can observe the winning document.
     */
    @Transactional
    public PrintingJob create(PrintingJob job, boolean initiallyQueued) {
        PrintingJob saved = mongoTemplate.insert(job);
        shopEventService.record(saved.getShopId(), ShopEventType.JOB_CREATED, saved.getId());
        if (initiallyQueued) {
            shopEventService.record(saved.getShopId(), ShopEventType.JOB_QUEUED, saved.getId());
        }
        return saved;
    }
}
