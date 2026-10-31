package com.pulkit.tap2print.publicapi.dto;

import java.time.Instant;
import java.util.List;

public record PublicQrInfoResponse(
        String shopName,
        List<String> paperSizes,
        long pricePerPageBwMinor,
        long pricePerPageColorMinor,
        int maxFileSizeMb,
        int maxPagesPerJob,
        int maxUploads,
        int remainingUploads,
        Instant expiresAt,
        boolean upiEnabled,
        boolean cashEnabled,
        String upiId,
        String upiPayeeName
) {}
