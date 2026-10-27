package com.pulkit.tap2print.events;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;

@Configuration
public class EventStreamConfig {

    @Bean(destroyMethod = "shutdownNow")
    public ScheduledExecutorService eventHeartbeatScheduler() {
        return Executors.newScheduledThreadPool(2, runnable -> {
            Thread thread = new Thread(runnable, "shop-event-heartbeat");
            thread.setDaemon(true);
            return thread;
        });
    }
}
