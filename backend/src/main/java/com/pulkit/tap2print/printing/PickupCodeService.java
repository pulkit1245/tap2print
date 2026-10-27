package com.pulkit.tap2print.printing;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Locale;

@Service
public class PickupCodeService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final SecretKeySpec key;

    public PickupCodeService(@Value("${app.pickup.secret}") String secret) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("app.pickup.secret must not be blank");
        }
        this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC_ALGORITHM);
    }

    public String generateCode() {
        return String.format(Locale.ROOT, "%06d", SECURE_RANDOM.nextInt(1_000_000));
    }

    /**
     * Deterministic pickup code for anonymous QR jobs so an idempotent complete can return the same
     * code again without ever storing the raw value.
     */
    public String deriveCode(String jobId) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(key);
            byte[] digest = mac.doFinal(("pickup:" + jobId)
                    .getBytes(StandardCharsets.UTF_8));
            int value = Math.floorMod(ByteBuffer.wrap(digest).getInt(), 1_000_000);
            return String.format(Locale.ROOT, "%06d", value);
        } catch (Exception e) {
            throw new IllegalStateException("Unable to derive pickup code", e);
        }
    }

    public String hash(String jobId, String code) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(key);
            byte[] digest = mac.doFinal((jobId + ":" + code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("Unable to hash pickup code", e);
        }
    }

    public boolean matches(String jobId, String code, String expectedHash) {
        if (code == null || expectedHash == null) {
            return false;
        }
        byte[] expected = expectedHash.getBytes(StandardCharsets.UTF_8);
        byte[] actual = hash(jobId, code).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expected, actual);
    }
}
