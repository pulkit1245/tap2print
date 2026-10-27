package com.pulkit.tap2print.receipts;

import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.payments.PaymentMethod;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.payments.UpiPaymentUri;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopAccessService;
import com.pulkit.tap2print.shops.ShopRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class ReceiptService {

    private final ReceiptRepository receiptRepository;
    private final PrintingJobRepository jobRepository;
    private final ShopAccessService shopAccessService;
    private final ShopRepository shopRepository;
    private final Clock clock;

    public PageResponse<ReceiptResponse> listForJob(String jobId, String userId,
                                                    int page, int size) {
        PrintingJob job = jobRepository.findById(jobId)
                .orElseThrow(() -> new NotFoundException("Job not found"));
        shopAccessService.requireMember(job.getShopId(), userId);
        Shop shop = requireShop(job.getShopId());
        Page<Receipt> receipts = receiptRepository.findByJobId(jobId,
                pageRequest(page, size));
        return PageResponse.of(receipts, receipt -> toResponse(receipt, shop));
    }

    public ReceiptResponse get(String receiptId, String userId) {
        Receipt receipt = receiptRepository.findById(receiptId)
                .orElseThrow(() -> new NotFoundException("Receipt not found"));
        shopAccessService.requireMember(receipt.getShopId(), userId);
        return toResponse(receipt, requireShop(receipt.getShopId()));
    }

    public PageResponse<ReceiptResponse> listForShop(String shopId, String userId,
                                                     Instant from, Instant to,
                                                     int page, int size) {
        shopAccessService.requireMember(shopId, userId);
        Shop shop = requireShop(shopId);
        Pageable pageable = pageRequest(page, size);
        Page<Receipt> receipts;
        if (from == null && to == null) {
            receipts = receiptRepository.findByShopId(shopId, pageable);
        } else {
            Instant effectiveFrom = from == null ? Instant.EPOCH : from;
            Instant effectiveTo = to == null ? Instant.now(clock) : to;
            receipts = receiptRepository.findByShopIdAndIssuedAtBetween(
                    shopId, effectiveFrom, effectiveTo, pageable);
        }
        return PageResponse.of(receipts, receipt -> toResponse(receipt, shop));
    }

    public ReceiptResponse toResponse(Receipt receipt) {
        return toResponse(receipt, requireShop(receipt.getShopId()));
    }

    public ReceiptResponse toResponse(Receipt receipt, Shop shop) {
        PrintingJob job = receipt.getJobId() == null ? null
                : jobRepository.findById(receipt.getJobId()).orElse(null);
        Instant documentDeletedAt = job == null || job.getDocument() == null
                ? null : job.getDocument().getDeletedAt();
        PaymentMethod paymentMethod = job != null && job.getPaymentMethod() != null
                ? job.getPaymentMethod() : receipt.getPaymentMethod();
        PaymentStatus paymentStatus = job != null && job.getPaymentStatus() != null
                ? job.getPaymentStatus()
                : receipt.getPaymentStatus() == null ? PaymentStatus.UNPAID
                        : receipt.getPaymentStatus();
        long amountDueMinor = job != null && job.getAmountDueMinor() > 0
                ? job.getAmountDueMinor() : receipt.getAmountMinor();
        String paymentReference = job != null && job.getPaymentReference() != null
                ? job.getPaymentReference() : receipt.getPaymentReference();
        Instant paidAt = job != null && job.getPaidAt() != null
                ? job.getPaidAt() : receipt.getPaidAt();
        String upiUri = UpiPaymentUri.upiEnabled(shop)
                ? UpiPaymentUri.build(shop, amountDueMinor,
                        receipt.getReceiptNumber() == null ? "Tap2Print" : receipt.getReceiptNumber())
                : null;
        return new ReceiptResponse(
                receipt.getId(),
                receipt.getReceiptNumber(),
                receipt.getShopId(),
                shop.getName(),
                receipt.getJobId(),
                receipt.getPrintAttemptId(),
                receipt.getOriginalReceiptId(),
                receipt.getType(),
                receipt.getPages(),
                receipt.getCopies(),
                receipt.getColor(),
                receipt.isDuplex(),
                receipt.getAmountMinor(),
                receipt.getCurrency(),
                receipt.getIssuedAt(),
                documentDeletedAt,
                upiUri,
                paymentMethod,
                paymentStatus,
                amountDueMinor,
                paymentReference,
                paidAt);
    }

    private Shop requireShop(String shopId) {
        return shopRepository.findById(shopId)
                .orElseThrow(() -> new NotFoundException("Shop not found"));
    }

    private Pageable pageRequest(int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        return PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "issuedAt"));
    }
}
