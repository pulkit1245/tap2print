package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.events.ShopEventService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.function.Consumer;

@Service
@RequiredArgsConstructor
public class JobStateService {

    private final MongoTemplate mongoTemplate;
    private final ShopEventService shopEventService;
    private final Clock clock;

    @Transactional
    public PrintingJob transition(String jobId, JobStatus expectedFrom, JobStatus to) {
        return transition(jobId, expectedFrom, to, null, update -> { });
    }

    @Transactional
    public PrintingJob transition(String jobId, JobStatus expectedFrom, JobStatus to,
                                  Consumer<Update> customizer) {
        return transition(jobId, expectedFrom, to, null, customizer);
    }

    /**
     * The only place that changes a printing job's status. The conditional update on
     * (id, status) makes concurrent transitions safe; exactly one caller wins.
     */
    @Transactional
    public PrintingJob transition(String jobId, JobStatus expectedFrom, JobStatus to,
                                  Criteria extraCriteria, Consumer<Update> customizer) {
        if (expectedFrom == null || !expectedFrom.canTransitionTo(to)) {
            throw new ConflictException("Invalid job transition: " + expectedFrom + " -> " + to);
        }

        Criteria criteria = Criteria.where("_id").is(jobId).and("status").is(expectedFrom);
        if (extraCriteria != null) {
            criteria = new Criteria().andOperator(criteria, extraCriteria);
        }

        Instant now = Instant.now(clock);
        Update update = new Update()
                .set("status", to)
                .set("updatedAt", now)
                .inc("version", 1)
                .push("timeline", JobStatusEvent.builder().status(to).at(now).build());
        if (customizer != null) {
            customizer.accept(update);
        }

        PrintingJob updated = mongoTemplate.findAndModify(
                Query.query(criteria),
                update,
                FindAndModifyOptions.options().returnNew(true),
                PrintingJob.class);
        if (updated == null) {
            throw new ConflictException("JOB_STATE_CONFLICT");
        }
        shopEventService.recordTransition(updated, expectedFrom, to);
        return updated;
    }
}
