package com.pulkit.tap2print.qrsessions;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.common.Hashing;
import com.pulkit.tap2print.publicapi.PublicFlowTestBase;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
@TestPropertySource(properties = "app.qr.max-uploads=2")
class QrSessionTest extends PublicFlowTestBase {

    @Autowired
    private QrSessionRepository qrSessionRepository;

    @Test
    void rawTokenIsNeverStored() throws Exception {
        AuthResponse owner = registerUser("qrraw@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "QR Raw Shop");
        QrSessionCreatedResponse created = createQrSession(owner, shop.id());
        String token = qrToken(created);

        QrSession session = qrSessionRepository.findByTokenHash(Hashing.sha256Hex(token))
                .orElseThrow();
        assertThat(session.getTokenHash()).isNotEqualTo(token);
        assertThat(mongoTemplate.findAll(QrSession.class))
                .noneMatch(stored -> token.equals(stored.getTokenHash()));
    }

    @Test
    void expiredSessionIsRejected() throws Exception {
        AuthResponse owner = registerUser("qrexpiry@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "QR Expiry Shop");
        QrSessionCreatedResponse created = createQrSession(owner, shop.id());

        ((MutableClock) clock).advance(Duration.ofMinutes(11));

        mockMvc.perform(get("/api/v1/public/qr/{token}", qrToken(created)))
                .andExpect(status().isNotFound());
    }

    @Test
    void revokedSessionIsRejected() throws Exception {
        AuthResponse owner = registerUser("qrrevoke@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "QR Revoke Shop");
        QrSessionCreatedResponse created = createQrSession(owner, shop.id());

        mockMvc.perform(delete("/api/v1/shops/{id}/qr-sessions/{sessionId}",
                        shop.id(), created.sessionId())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/v1/public/qr/{token}", qrToken(created)))
                .andExpect(status().isNotFound());
    }

    @Test
    void maxUploadsIsEnforced() throws Exception {
        AuthResponse owner = registerUser("qrmax@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "QR Max Shop");
        QrSessionCreatedResponse created = createQrSession(owner, shop.id());
        String token = qrToken(created);

        initiateUpload(token, "max-1", uploadRequest("a.pdf", 100L));
        initiateUpload(token, "max-2", uploadRequest("b.pdf", 100L));

        mockMvc.perform(postUploads(token, "max-3"))
                .andExpect(status().isConflict());
    }

    private org.springframework.test.web.servlet.RequestBuilder postUploads(String token,
                                                                           String key)
            throws Exception {
        return org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .post("/api/v1/public/qr/{token}/uploads", token)
                .header("Idempotency-Key", key)
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content(json(uploadRequest("c.pdf", 100L)));
    }
}
