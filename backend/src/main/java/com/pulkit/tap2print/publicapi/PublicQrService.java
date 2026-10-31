package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.payments.UpiPaymentUri;
import com.pulkit.tap2print.publicapi.dto.PublicQrInfoResponse;
import com.pulkit.tap2print.qrsessions.QrSession;
import com.pulkit.tap2print.qrsessions.QrSessionService;
import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopRepository;
import com.pulkit.tap2print.shops.ShopSettings;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class PublicQrService {

    private final QrSessionService qrSessionService;
    private final ShopRepository shopRepository;

    public PublicQrInfoResponse info(String token) {
        QrSession session = qrSessionService.requireActive(token);
        Shop shop = shopRepository.findById(session.getShopId())
                .orElseThrow(() -> new NotFoundException("Shop not found"));
        ShopSettings settings = shop.getSettings() == null
                ? new ShopSettings() : shop.getSettings();
        List<String> paperSizes = settings.getSupportedPaperSizes() == null
                ? List.of() : List.copyOf(settings.getSupportedPaperSizes());
        boolean upiEnabled = UpiPaymentUri.upiEnabled(shop);
        return new PublicQrInfoResponse(
                shop.getName(),
                paperSizes,
                settings.getPricePerPageBwMinor(),
                settings.getPricePerPageColorMinor(),
                settings.getMaxFileSizeMb(),
                settings.getMaxPagesPerJob(),
                session.getMaxUploads(),
                Math.max(0, session.getMaxUploads() - session.getUploadCount()),
                session.getExpiresAt(),
                upiEnabled,
                settings.isAcceptsCash(),
                upiEnabled ? settings.getUpiId().trim() : null,
                UpiPaymentUri.payeeName(shop));
    }
}
