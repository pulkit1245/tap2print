package com.pulkit.tap2print.ratelimit;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
@EnableConfigurationProperties(PublicRateLimitProperties.class)
public class InMemoryPublicRateLimiter implements PublicRateLimiter {

    private final PublicRateLimitProperties properties;
    private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();

    public InMemoryPublicRateLimiter(PublicRateLimitProperties properties) {
        this.properties = properties;
    }

    @Override
    public Decision check(String clientIp, String token) {
        if (clientIp != null && !consume("ip:" + clientIp,
                properties.getIpCapacity(),
                properties.getIpRefillTokens(),
                properties.getIpRefillSeconds())) {
            return Decision.deny(properties.getRetryAfterSeconds());
        }
        if (token != null && !consume("token:" + token,
                properties.getTokenCapacity(),
                properties.getTokenRefillTokens(),
                properties.getTokenRefillSeconds())) {
            return Decision.deny(properties.getRetryAfterSeconds());
        }
        return Decision.allow();
    }

    private boolean consume(String key, long capacity, long refillTokens, long refillSeconds) {
        Bucket bucket = buckets.computeIfAbsent(key,
                ignored -> newBucket(capacity, refillTokens, refillSeconds));
        return bucket.tryConsume(1);
    }

    private Bucket newBucket(long capacity, long refillTokens, long refillSeconds) {
        long safeCapacity = Math.max(capacity, 1);
        long safeTokens = Math.max(refillTokens, 1);
        long safeSeconds = Math.max(refillSeconds, 1);
        Bandwidth limit = Bandwidth.classic(safeCapacity,
                Refill.greedy(safeTokens, Duration.ofSeconds(safeSeconds)));
        return Bucket.builder().addLimit(limit).build();
    }
}
