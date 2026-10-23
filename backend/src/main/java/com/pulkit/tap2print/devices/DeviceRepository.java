package com.pulkit.tap2print.devices;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface DeviceRepository extends MongoRepository<Device, String> {

    Page<Device> findByShopId(String shopId, Pageable pageable);
}
