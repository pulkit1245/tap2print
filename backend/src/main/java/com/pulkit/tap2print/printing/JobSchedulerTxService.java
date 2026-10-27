package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.attempts.AttemptStatus;
import com.pulkit.tap2print.attempts.PrintAttempt;
import com.pulkit.tap2print.common.ConflictException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
@RequiredArgsConstructor
public class JobSchedulerTxService {

    private final JobStateService jobStateService;
    private final MongoTemplate mongoTemplate;

    @Transactional
    public boolean reconcileLease(String jobId, String attemptId, Instant now) {
        try {
            jobStateService.transition(jobId, JobStatus.PRINTING, JobStatus.PRINT_FAILED,
                    Criteria.where("claim.leaseExpiresAt").lte(now),
                    update -> update.unset("claim"));
        } catch (ConflictException e) {
            return false;
        }

        if (attemptId != null) {
            mongoTemplate.updateFirst(
                    Query.query(Criteria.where("_id").is(attemptId)
                            .and("status").is(AttemptStatus.IN_PROGRESS)),
                    new Update()
                            .set("status", AttemptStatus.ABANDONED)
                            .set("activeJobId", null)
                            .set("endedAt", now),
                    PrintAttempt.class);
        }
        return true;
    }
}
