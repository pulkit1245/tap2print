package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.payments.PaymentService;
import com.pulkit.tap2print.payments.dto.MarkPaidRequest;
import com.pulkit.tap2print.printing.dto.ClaimRequest;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.CreateWalkInJobRequest;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationRequest;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationResponse;
import com.pulkit.tap2print.printing.dto.PickupVerificationResponse;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;
import com.pulkit.tap2print.printing.dto.VerifyPickupRequest;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PrintingJobController {

    private final JobService jobService;
    private final ClaimService claimService;
    private final JobDownloadService jobDownloadService;
    private final PaymentService paymentService;

    @PostMapping("/shops/{id}/printing-jobs")
    public ResponseEntity<WalkInJobCreatedResponse> createWalkIn(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody CreateWalkInJobRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(jobService.createWalkIn(id, principal.userId(), idempotencyKey, req));
    }

    @GetMapping("/shops/{id}/printing-jobs")
    public PageResponse<PrintingJobResponse> list(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id,
            @RequestParam(required = false) List<JobStatus> status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return jobService.list(id, principal.userId(), status, page, size);
    }

    @GetMapping("/printing-jobs/{id}")
    public PrintingJobResponse get(@AuthenticationPrincipal AuthPrincipal principal,
                                   @PathVariable String id) {
        return jobService.get(id, principal.userId());
    }

    @PostMapping("/printing-jobs/{id}/cancel")
    public PrintingJobResponse cancel(@AuthenticationPrincipal AuthPrincipal principal,
                                      @PathVariable String id) {
        return jobService.cancel(id, principal.userId());
    }

    @PostMapping("/printing-jobs/{id}/requeue")
    public PrintingJobResponse requeue(@AuthenticationPrincipal AuthPrincipal principal,
                                       @PathVariable String id) {
        return jobService.requeue(id, principal.userId());
    }

    @PostMapping("/printing-jobs/{id}/claim")
    public ClaimResponse claim(@AuthenticationPrincipal AuthPrincipal principal,
                               @PathVariable String id,
                               @Valid @RequestBody ClaimRequest req) {
        return claimService.claim(id, principal.userId(), req.deviceId());
    }

    @PostMapping("/printing-jobs/{id}/download-authorization")
    public DownloadAuthorizationResponse downloadAuthorization(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id,
            @Valid @RequestBody DownloadAuthorizationRequest req) {
        return jobDownloadService.authorize(id, principal.userId(), req.deviceId());
    }

    @PostMapping("/printing-jobs/{id}/payment/mark-paid")
    public PrintingJobResponse markPaid(@AuthenticationPrincipal AuthPrincipal principal,
                                        @PathVariable String id,
                                        @Valid @RequestBody MarkPaidRequest req) {
        return paymentService.markPaid(id, principal.userId(), req);
    }

    @PostMapping("/printing-jobs/{id}/payment/reset")
    public PrintingJobResponse resetPayment(@AuthenticationPrincipal AuthPrincipal principal,
                                            @PathVariable String id) {
        return paymentService.reset(id, principal.userId());
    }

    @PostMapping("/printing-jobs/{id}/verify-pickup")
    public PickupVerificationResponse verifyPickup(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id,
            @Valid @RequestBody VerifyPickupRequest req) {
        return jobService.verifyPickup(id, principal.userId(), req.code());
    }
}
