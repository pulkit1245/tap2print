package com.pulkit.tap2print.retention;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface CleanupTaskRepository extends MongoRepository<CleanupTask, String> {

    List<CleanupTask> findByResourceTypeAndResourceId(CleanupResourceType resourceType,
                                                      String resourceId);
}
