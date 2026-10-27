package com.pulkit.tap2print.receipts;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.Instant;
import java.util.Optional;

public interface ReceiptRepository extends MongoRepository<Receipt, String> {

    Optional<Receipt> findByPrintAttemptId(String printAttemptId);

    Optional<Receipt> findFirstByJobIdAndTypeOrderByIssuedAtAsc(String jobId, ReceiptType type);

    Page<Receipt> findByJobId(String jobId, Pageable pageable);

    Page<Receipt> findByShopId(String shopId, Pageable pageable);

    Page<Receipt> findByShopIdAndIssuedAtBetween(String shopId, Instant from, Instant to,
                                                  Pageable pageable);
}
