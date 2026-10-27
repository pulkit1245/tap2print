package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.common.ConflictException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;

@Component
@RequiredArgsConstructor
public class JobScheduler {

    private static final int MAX_ITERATIONS = 1000;

    private final MongoTemplate mongoTemplate;
    private final JobStateService jobStateService;
    private final JobSchedulerTxService schedulerTxService;
    private final Clock clock;

    @Scheduled(fixedDelayString = "${app.printing.claim-lease-reconcile-ms:30000}")
    public void reconcileExpiredLeases() {
        Instant now = Instant.now(clock);
        for (int i = 0; i < MAX_ITERATIONS; i++) {
            PrintingJob candidate = mongoTemplate.findOne(
                    Query.query(Criteria.where("status").is(JobStatus.PRINTING)
                            .and("claim.leaseExpiresAt").lte(now)),
                    PrintingJob.class);
            if (candidate == null) {
                return;
            }
            String attemptId = candidate.getClaim() == null
                    ? null : candidate.getClaim().getAttemptId();
            if (!schedulerTxService.reconcileLease(candidate.getId(), attemptId, now)) {
                continue;
            }
        }
    }

    @Scheduled(fixedDelayString = "${app.printing.scheduled-promoter-ms:30000}")
    public void promoteScheduledJobs() {
        Instant now = Instant.now(clock);
        for (int i = 0; i < MAX_ITERATIONS; i++) {
            PrintingJob candidate = mongoTemplate.findOne(
                    Query.query(Criteria.where("status").is(JobStatus.SCHEDULED)
                            .and("scheduledFor").lte(now)),
                    PrintingJob.class);
            if (candidate == null) {
                return;
            }
            try {
                jobStateService.transition(candidate.getId(), JobStatus.SCHEDULED,
                        JobStatus.QUEUED, Criteria.where("scheduledFor").lte(now),
                        update -> { });
            } catch (ConflictException ignored) {
                // Another instance won; re-query.
            }
        }
    }
}
