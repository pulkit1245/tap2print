package com.pulkit.tap2print.storage;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

@TestConfiguration(proxyBeanMethods = false)
public class InMemoryStorageConfig {

    @Bean
    @Primary
    public InMemoryStorageService inMemoryStorageService() {
        return new InMemoryStorageService();
    }
}
