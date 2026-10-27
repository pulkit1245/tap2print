package com.pulkit.tap2print.qrsessions;

import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/shops/{id}/qr-sessions")
@RequiredArgsConstructor
public class QrSessionController {

    private final QrSessionService qrSessionService;

    @PostMapping
    public ResponseEntity<QrSessionCreatedResponse> create(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(qrSessionService.create(id, principal.userId()));
    }

    @DeleteMapping("/{sessionId}")
    public ResponseEntity<Void> revoke(@AuthenticationPrincipal AuthPrincipal principal,
                                       @PathVariable String id,
                                       @PathVariable String sessionId) {
        qrSessionService.revoke(id, sessionId, principal.userId());
        return ResponseEntity.noContent().build();
    }
}
