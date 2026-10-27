package com.pulkit.tap2print.events;

import com.pulkit.tap2print.events.dto.ShopEventResponse;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.shops.ShopAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ShopEventService {

    public static final int MAX_EVENTS_PER_READ = 200;

    private final ShopEventRepository eventRepository;
    private final MongoTemplate mongoTemplate;
    private final EventBroadcaster broadcaster;
    private final ShopAccessService shopAccessService;
    private final Clock clock;

    /**
     * Persists an event with the next per-shop sequence. When called inside a transaction the
     * broadcast is deferred until after commit so subscribers never observe rolled-back state.
     */
    public ShopEvent record(String shopId, ShopEventType type, String jobId) {
        long seq = nextSeq(shopId);
        ShopEvent event = ShopEvent.builder()
                .id(UUID.randomUUID().toString())
                .shopId(shopId)
                .seq(seq)
                .type(type)
                .jobId(jobId)
                .createdAt(Instant.now(clock))
                .build();
        ShopEvent saved = eventRepository.insert(event);
        publishAfterCommit(saved);
        return saved;
    }

    /**
     * Called by the single job state transition gate so event persistence shares the caller's
     * transaction.
     */
    public void recordTransition(PrintingJob job, JobStatus from, JobStatus to) {
        ShopEventType type = eventFor(from, to);
        if (type != null) {
            record(job.getShopId(), type, job.getId());
        }
    }

    public List<ShopEventResponse> list(String shopId, String userId, long since) {
        shopAccessService.requireMember(shopId, userId);
        List<ShopEvent> events = eventRepository
                .findByShopIdAndSeqGreaterThanOrderBySeqAsc(shopId, Math.max(since, 0L),
                        PageRequest.of(0, MAX_EVENTS_PER_READ));
        return events.stream().map(this::toResponse).toList();
    }

    public List<ShopEvent> replay(String shopId, long since, int limit) {
        int safeLimit = Math.min(Math.max(limit, 1), MAX_EVENTS_PER_READ);
        return eventRepository.findByShopIdAndSeqGreaterThanOrderBySeqAsc(shopId,
                Math.max(since, 0L), PageRequest.of(0, safeLimit));
    }

    public List<ShopEvent> replayAll(String shopId, long since) {
        List<ShopEvent> all = new ArrayList<>();
        long cursor = Math.max(since, 0L);
        while (true) {
            List<ShopEvent> page = replay(shopId, cursor, MAX_EVENTS_PER_READ);
            if (page.isEmpty()) {
                return all;
            }
            all.addAll(page);
            cursor = page.get(page.size() - 1).getSeq();
            if (page.size() < MAX_EVENTS_PER_READ) {
                return all;
            }
        }
    }

    public ShopEventResponse toResponse(ShopEvent event) {
        return new ShopEventResponse(event.getId(), event.getShopId(), event.getSeq(),
                event.getType(), event.getJobId(), event.getCreatedAt());
    }

    private long nextSeq(String shopId) {
        ShopEventCounter counter = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(shopId)),
                new Update().inc("seq", 1),
                FindAndModifyOptions.options().upsert(true).returnNew(true),
                ShopEventCounter.class);
        return counter == null ? 1L : counter.getSeq();
    }

    private void publishAfterCommit(ShopEvent event) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    broadcaster.publish(event);
                }
            });
        } else {
            broadcaster.publish(event);
        }
    }

    private ShopEventType eventFor(JobStatus from, JobStatus to) {
        return switch (to) {
            case QUEUED -> from == JobStatus.PRINT_FAILED
                    ? ShopEventType.JOB_REQUEUED : ShopEventType.JOB_QUEUED;
            case PRINTING -> ShopEventType.JOB_CLAIMED;
            case PRINTED -> ShopEventType.JOB_PRINTED;
            case PRINT_FAILED, UPLOAD_FAILED -> ShopEventType.JOB_FAILED;
            case CANCELLED -> ShopEventType.JOB_CANCELLED;
            case EXPIRED -> ShopEventType.JOB_EXPIRED;
            default -> null;
        };
    }
}
