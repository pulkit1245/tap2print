package com.pulkit.tap2print.ratelimit;

public interface PublicRateLimiter {

    Decision check(String clientIp, String token);

    record Decision(boolean allowed, long retryAfterSeconds) {

        public static Decision allow() {
            return new Decision(true, 0);
        }

        public static Decision deny(long retryAfterSeconds) {
            return new Decision(false, retryAfterSeconds);
        }
    }
}
