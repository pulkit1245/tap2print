package com.pulkit.tap2print.auth;

import com.pulkit.tap2print.common.UnauthorizedException;
import com.pulkit.tap2print.users.User;
import com.pulkit.tap2print.users.UserRepository;
import com.pulkit.tap2print.users.UserStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class RefreshTokenService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int TOKEN_BYTES = 32; // 256 bits

    private final RefreshTokenRepository refreshTokenRepository;
    private final UserRepository userRepository;
    private final Clock clock;

    @Value("${app.jwt.refresh-token-days:30}")
    private long refreshTokenDays;

    /** Issues a brand-new refresh token family. */
    public IssuedRefreshToken issue(String userId, String deviceLabel) {
        return create(userId, UUID.randomUUID().toString(), deviceLabel);
    }

    /**
     * Rotates a refresh token inside its family. Reusing an already-revoked token revokes the whole
     * family (theft detection) and is rejected.
     */
    public RotationResult rotate(String rawToken) {
        RefreshToken current = refreshTokenRepository.findByTokenHash(hash(rawToken))
                .orElseThrow(() -> new UnauthorizedException("Invalid refresh token"));

        if (current.getRevokedAt() != null) {
            revokeFamily(current.getFamilyId());
            throw new UnauthorizedException("Refresh token has been revoked");
        }

        Instant now = Instant.now(clock);
        if (current.getExpiresAt() != null && current.getExpiresAt().isBefore(now)) {
            throw new UnauthorizedException("Refresh token has expired");
        }

        User user = userRepository.findById(current.getUserId())
                .orElseThrow(() -> new UnauthorizedException("Invalid refresh token"));
        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new UnauthorizedException("Invalid refresh token");
        }

        IssuedRefreshToken next = create(user.getId(), current.getFamilyId(), current.getDeviceLabel());

        current.setRevokedAt(now);
        current.setReplacedBy(next.token().getId());
        refreshTokenRepository.save(current);

        return new RotationResult(user, next);
    }

    /** Revokes the whole family that the presented token belongs to. Idempotent. */
    public void revoke(String rawToken) {
        refreshTokenRepository.findByTokenHash(hash(rawToken))
                .ifPresent(current -> revokeFamily(current.getFamilyId()));
    }

    private IssuedRefreshToken create(String userId, String familyId, String deviceLabel) {
        byte[] raw = new byte[TOKEN_BYTES];
        SECURE_RANDOM.nextBytes(raw);
        String tokenValue = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);

        Instant now = Instant.now(clock);
        RefreshToken token = RefreshToken.builder()
                .userId(userId)
                .tokenHash(hash(tokenValue))
                .familyId(familyId)
                .deviceLabel(deviceLabel)
                .createdAt(now)
                .expiresAt(now.plus(refreshTokenDays, ChronoUnit.DAYS))
                .build();

        return new IssuedRefreshToken(refreshTokenRepository.save(token), tokenValue);
    }

    private void revokeFamily(String familyId) {
        Instant now = Instant.now(clock);
        List<RefreshToken> family = refreshTokenRepository.findByFamilyId(familyId);
        for (RefreshToken token : family) {
            if (token.getRevokedAt() == null) {
                token.setRevokedAt(now);
                refreshTokenRepository.save(token);
            }
        }
    }

    private String hash(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    public record IssuedRefreshToken(RefreshToken token, String value) {
    }

    public record RotationResult(User user, IssuedRefreshToken token) {
    }
}
