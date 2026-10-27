package com.pulkit.tap2print.qrsessions;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Optional;

public interface QrSessionRepository extends MongoRepository<QrSession, String> {

    Optional<QrSession> findByTokenHash(String tokenHash);

    Optional<QrSession> findByIdAndShopId(String id, String shopId);
}
