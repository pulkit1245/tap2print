package com.pulkit.tap2print.shops;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

public interface ShopRepository extends MongoRepository<Shop, String> {

    @Query("{ 'members': { $elemMatch: { 'userId': ?0, 'status': 'ACTIVE' } } }")
    Page<Shop> findActiveByMember(String userId, Pageable pageable);
}
