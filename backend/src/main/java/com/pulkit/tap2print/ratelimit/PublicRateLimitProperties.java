package com.pulkit.tap2print.ratelimit;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Getter
@Setter
@ConfigurationProperties(prefix = "app.rate-limit.public")
public class PublicRateLimitProperties {

    private long ipCapacity = 120;

    private long ipRefillTokens = 120;

    private long ipRefillSeconds = 60;

    private long tokenCapacity = 60;

    private long tokenRefillTokens = 60;

    private long tokenRefillSeconds = 60;

    private long retryAfterSeconds = 60;
}
