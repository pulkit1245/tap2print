package com.pulkit.tap2print.printing;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.Optional;

public interface PrintingJobRepository extends MongoRepository<PrintingJob, String> {

    Optional<PrintingJob> findByShopIdAndIdempotencyKey(String shopId, String idempotencyKey);

    Optional<PrintingJob> findByTrackingTokenHash(String trackingTokenHash);

    Page<PrintingJob> findByShopId(String shopId, Pageable pageable);

    Page<PrintingJob> findByShopIdAndStatusIn(String shopId, Collection<JobStatus> statuses,
                                               Pageable pageable);
}
