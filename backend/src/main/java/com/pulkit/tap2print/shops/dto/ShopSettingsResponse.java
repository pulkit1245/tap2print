package com.pulkit.tap2print.shops.dto;

import java.util.List;

public record ShopSettingsResponse(
        List<String> supportedPaperSizes,
        long pricePerPageBwMinor,
        long pricePerPageColorMinor,
        int duplexDiscountPercent,
        int maxFileSizeMb,
        int maxPagesPerJob,
        String upiId,
        boolean deleteLocalAfterPrint,
        String upiPayeeName,
        boolean acceptsCash,
        boolean acceptsUpi
) {
    public ShopSettingsResponse(
            List<String> supportedPaperSizes,
            long pricePerPageBwMinor,
            long pricePerPageColorMinor,
            int duplexDiscountPercent,
            int maxFileSizeMb,
            int maxPagesPerJob,
            String upiId,
            boolean deleteLocalAfterPrint
    ) {
        this(supportedPaperSizes, pricePerPageBwMinor, pricePerPageColorMinor,
                duplexDiscountPercent, maxFileSizeMb, maxPagesPerJob, upiId,
                deleteLocalAfterPrint, null, true, true);
    }
}
