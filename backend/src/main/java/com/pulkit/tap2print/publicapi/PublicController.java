package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.payments.PaymentService;
import com.pulkit.tap2print.payments.dto.SelectPaymentMethodRequest;
import com.pulkit.tap2print.payments.dto.UpiIntentResponse;
import com.pulkit.tap2print.payments.dto.UpiSubmittedRequest;
import com.pulkit.tap2print.publicapi.dto.PublicQrInfoResponse;
import com.pulkit.tap2print.publicapi.dto.PublicTrackingResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCompleteResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/public")
@RequiredArgsConstructor
public class PublicController {

    private final PublicQrService publicQrService;
    private final PublicUploadService publicUploadService;
    private final PublicTrackingService publicTrackingService;
    private final PaymentService paymentService;

    @GetMapping("/qr/{token}")
    public PublicQrInfoResponse qrInfo(@PathVariable String token) {
        return publicQrService.info(token);
    }

    @PostMapping("/qr/{token}/uploads")
    public ResponseEntity<PublicUploadCreatedResponse> createUpload(
            @PathVariable String token,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody PublicUploadRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(publicUploadService.initiate(token, idempotencyKey, req));
    }

    @PostMapping("/uploads/{jobId}/complete")
    public PublicUploadCompleteResponse completeUpload(
            @PathVariable String jobId,
            @RequestHeader(value = "X-Upload-Token", required = false) String uploadToken) {
        return publicUploadService.complete(jobId, uploadToken);
    }

    @GetMapping("/track/{trackingToken}")
    public PublicTrackingResponse track(@PathVariable String trackingToken) {
        return publicTrackingService.track(trackingToken);
    }

    @PostMapping("/track/{trackingToken}/payment/method")
    public PublicTrackingResponse selectPaymentMethod(
            @PathVariable String trackingToken,
            @Valid @RequestBody SelectPaymentMethodRequest req) {
        paymentService.selectMethod(trackingToken, req.method());
        return publicTrackingService.track(trackingToken);
    }

    @PostMapping("/track/{trackingToken}/payment/upi-intent")
    public UpiIntentResponse upiIntent(@PathVariable String trackingToken) {
        return paymentService.upiIntent(trackingToken);
    }

    @PostMapping("/track/{trackingToken}/payment/submitted")
    public PublicTrackingResponse submitUpiPayment(
            @PathVariable String trackingToken,
            @Valid @RequestBody(required = false) UpiSubmittedRequest req) {
        paymentService.submitUpi(trackingToken, req == null ? null : req.reference());
        return publicTrackingService.track(trackingToken);
    }

    @DeleteMapping("/track/{trackingToken}/document")
    public ResponseEntity<Void> deleteDocument(@PathVariable String trackingToken) {
        publicTrackingService.deleteDocument(trackingToken);
        return ResponseEntity.noContent().build();
    }
}
