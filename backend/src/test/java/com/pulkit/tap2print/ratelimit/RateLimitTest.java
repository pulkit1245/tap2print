package com.pulkit.tap2print.ratelimit;

import com.pulkit.tap2print.MongoTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = {
        "app.rate-limit.public.ip-capacity=3",
        "app.rate-limit.public.ip-refill-tokens=1",
        "app.rate-limit.public.ip-refill-seconds=3600",
        "app.rate-limit.public.token-capacity=3",
        "app.rate-limit.public.token-refill-tokens=1",
        "app.rate-limit.public.token-refill-seconds=3600",
        "app.rate-limit.public.retry-after-seconds=7"
})
class RateLimitTest extends MongoTestBase {

    @Test
    void tokenBucketReturns429WithRetryAfter() throws Exception {
        for (int i = 1; i <= 3; i++) {
            mockMvc.perform(get("/api/v1/public/track/{token}", "rate-limited-token")
                            .header("X-Forwarded-For", "10.10.0." + i))
                    .andExpect(status().isNotFound());
        }
        mockMvc.perform(get("/api/v1/public/track/{token}", "rate-limited-token")
                        .header("X-Forwarded-For", "10.10.0.4"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "7"));
    }

    @Test
    void ipBucketReturns429AcrossDifferentTokens() throws Exception {
        for (int i = 1; i <= 3; i++) {
            mockMvc.perform(get("/api/v1/public/track/{token}", "ip-token-" + i)
                            .header("X-Forwarded-For", "10.20.0.1"))
                    .andExpect(status().isNotFound());
        }
        mockMvc.perform(get("/api/v1/public/track/{token}", "ip-token-4")
                        .header("X-Forwarded-For", "10.20.0.1"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "7"));
    }
}
