package com.pulkit.tap2print.events;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface ShopEventRepository extends MongoRepository<ShopEvent, String> {

    List<ShopEvent> findByShopIdAndSeqGreaterThanOrderBySeqAsc(String shopId, long seq,
                                                               Pageable pageable);
}
