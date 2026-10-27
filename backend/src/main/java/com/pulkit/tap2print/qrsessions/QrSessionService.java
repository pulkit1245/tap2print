package com.pulkit.tap2print.qrsessions;

import com.pulkit.tap2print.audit.AuditEventType;
import com.pulkit.tap2print.audit.AuditService;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.Hashing;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.ShopAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class QrSessionService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int TOKEN_BYTES = 32;

    private final QrSessionRepository qrSessionRepository;
    private final ShopAccessService shopAccessService;
    private final MongoTemplate mongoTemplate;
    private final AuditService auditService;
    private final Clock clock;

    @Value("${app.qr.ttl-minutes:10}")
    private long ttlMinutes;

    @Value("${app.qr.max-uploads:20}")
    private int maxUploads;

    @Value("${app.public-base-url:http://localhost:5173}")
    private String publicBaseUrl;

    public QrSessionCreatedResponse create(String shopId, String userId) {
        shopAccessService.requireMember(shopId, userId);

        byte[] raw = new byte[TOKEN_BYTES];
        SECURE_RANDOM.nextBytes(raw);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);

        Instant now = Instant.now(clock);
        Instant expiresAt = now.plus(ttlMinutes, ChronoUnit.MINUTES);
        QrSession session = QrSession.builder()
                .shopId(shopId)
                .tokenHash(Hashing.sha256Hex(token))
                .createdBy(userId)
                .createdAt(now)
                .expiresAt(expiresAt)
                .status(QrSessionStatus.ACTIVE)
                .uploadCount(0)
                .maxUploads(maxUploads)
                .build();
        QrSession saved = qrSessionRepository.save(session);
        auditService.record(shopId, userId, null, AuditEventType.QR_CREATE,
                Map.of("sessionId", saved.getId()));

        String base = publicBaseUrl.endsWith("/")
                ? publicBaseUrl.substring(0, publicBaseUrl.length() - 1)
                : publicBaseUrl;
        return new QrSessionCreatedResponse(saved.getId(), base + "/s/" + token, expiresAt);
    }

    public void revoke(String shopId, String sessionId, String userId) {
        shopAccessService.requireMember(shopId, userId);
        QrSession session = qrSessionRepository.findByIdAndShopId(sessionId, shopId)
                .orElseThrow(() -> new NotFoundException("QR session not found"));
        if (session.getStatus() != QrSessionStatus.REVOKED) {
            session.setStatus(QrSessionStatus.REVOKED);
            qrSessionRepository.save(session);
        }
    }

    public QrSession requireActive(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new NotFoundException("Invalid or expired QR code");
        }
        QrSession session = qrSessionRepository.findByTokenHash(Hashing.sha256Hex(rawToken))
                .orElseThrow(() -> new NotFoundException("Invalid or expired QR code"));
        Instant now = Instant.now(clock);
        if (session.getStatus() != QrSessionStatus.ACTIVE
                || session.getExpiresAt() == null
                || !session.getExpiresAt().isAfter(now)) {
            throw new NotFoundException("Invalid or expired QR code");
        }
        return session;
    }

    /**
     * Atomically consumes one upload slot. The conditional update also re-checks expiry and status,
     * so concurrent uploads can never exceed maxUploads.
     */
    public QrSession consumeUpload(String rawToken) {
        QrSession session = requireActive(rawToken);
        Instant now = Instant.now(clock);
        QrSession updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(session.getId())
                        .and("status").is(QrSessionStatus.ACTIVE)
                        .and("expiresAt").gt(now)
                        .and("uploadCount").lt(session.getMaxUploads())),
                new Update().inc("uploadCount", 1),
                FindAndModifyOptions.options().returnNew(true),
                QrSession.class);
        if (updated != null) {
            return updated;
        }
        QrSession current = qrSessionRepository.findById(session.getId())
                .orElseThrow(() -> new NotFoundException("Invalid or expired QR code"));
        if (current.getStatus() != QrSessionStatus.ACTIVE
                || current.getExpiresAt() == null
                || !current.getExpiresAt().isAfter(now)) {
            throw new NotFoundException("Invalid or expired QR code");
        }
        throw new ConflictException("QR session upload limit reached");
    }

    public void releaseUpload(String sessionId) {
        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(sessionId).and("uploadCount").gt(0)),
                new Update().inc("uploadCount", -1),
                QrSession.class);
    }
}
