package com.pulkit.tap2print.receipts;

import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ReceiptController {

    private final ReceiptService receiptService;

    @GetMapping("/printing-jobs/{id}/receipts")
    public PageResponse<ReceiptResponse> listForJob(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return receiptService.listForJob(id, principal.userId(), page, size);
    }

    @GetMapping("/receipts/{id}")
    public ReceiptResponse get(@AuthenticationPrincipal AuthPrincipal principal,
                               @PathVariable String id) {
        return receiptService.get(id, principal.userId());
    }

    @GetMapping("/shops/{id}/receipts")
    public PageResponse<ReceiptResponse> listForShop(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String id,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return receiptService.listForShop(id, principal.userId(), from, to, page, size);
    }
}
