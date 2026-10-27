package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.common.Hashing;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

@Service
public class TrackingTokenService {

    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final SecretKeySpec key;

    public TrackingTokenService(@Value("${app.tracking.secret}") String secret) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("app.tracking.secret must not be blank");
        }
        this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC_ALGORITHM);
    }

    /**
     * Stable per-job tracking token. Deriving it (instead of storing the raw value) keeps the
     * database hash-only while still allowing an idempotent completion to return the same token.
     */
    public String derive(String jobId) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(key);
            byte[] digest = mac.doFinal(("track:" + jobId).getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (Exception e) {
            throw new IllegalStateException("Unable to derive tracking token", e);
        }
    }

    public String hash(String rawToken) {
        return Hashing.sha256Hex(rawToken);
    }

    public boolean matches(String rawToken, String expectedHash) {
        return Hashing.constantTimeEquals(hash(rawToken), expectedHash);
    }
}
