package com.pulkit.tap2print.attempts;

import com.pulkit.tap2print.attempts.dto.CompleteAttemptRequest;
import com.pulkit.tap2print.attempts.dto.ExtendLeaseRequest;
import com.pulkit.tap2print.attempts.dto.FailAttemptRequest;
import com.pulkit.tap2print.attempts.dto.LeaseResponse;
import com.pulkit.tap2print.attempts.dto.PrintAttemptResponse;
import com.pulkit.tap2print.attempts.dto.ReprintRequest;
import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PrintAttemptController {

    private final PrintAttemptService attemptService;

    @PostMapping("/print-attempts/{id}/complete")
    public ReceiptResponse complete(@AuthenticationPrincipal AuthPrincipal principal,
                                    @PathVariable String id,
                                    @RequestHeader(value = "Idempotency-Key", required = false)
                                    String idempotencyKey,
                                    @Valid @RequestBody(required = false)
                                    CompleteAttemptRequest req) {
        String printerLabel = req == null ? null : req.printerLabel();
        return attemptService.complete(id, principal.userId(), printerLabel, idempotencyKey);
    }

    @PostMapping("/print-attempts/{id}/fail")
    public PrintAttemptResponse fail(@AuthenticationPrincipal AuthPrincipal principal,
                                     @PathVariable String id,
                                     @Valid @RequestBody FailAttemptRequest req) {
        return attemptService.fail(id, principal.userId(), req.reason(), req.note(),
                req.requeue());
    }

    @PostMapping("/print-attempts/{id}/extend-lease")
    public LeaseResponse extendLease(@AuthenticationPrincipal AuthPrincipal principal,
                                     @PathVariable String id,
                                     @Valid @RequestBody ExtendLeaseRequest req) {
        return attemptService.extendLease(id, principal.userId(), req.deviceId());
    }

    @PostMapping("/printing-jobs/{id}/reprints")
    public ResponseEntity<PrintAttemptResponse> reprint(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody ReprintRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(attemptService.createReprint(id, principal.userId(), req.deviceId(),
                        idempotencyKey));
    }
}
