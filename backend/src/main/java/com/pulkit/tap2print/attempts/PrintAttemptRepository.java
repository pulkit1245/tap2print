package com.pulkit.tap2print.attempts;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Optional;

public interface PrintAttemptRepository extends MongoRepository<PrintAttempt, String> {

    long countByJobId(String jobId);

    Optional<PrintAttempt> findByJobIdAndIdempotencyKey(String jobId, String idempotencyKey);
}
