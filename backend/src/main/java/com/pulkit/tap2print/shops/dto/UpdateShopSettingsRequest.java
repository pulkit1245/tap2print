package com.pulkit.tap2print.shops.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public record UpdateShopSettingsRequest(
        List<@NotBlank String> supportedPaperSizes,
        @Min(0) Long pricePerPageBwMinor,
        @Min(0) Long pricePerPageColorMinor,
        @Min(0) @Max(50) Integer duplexDiscountPercent,
        @Min(1) @Max(50) Integer maxFileSizeMb,
        @Min(1) Integer maxPagesPerJob,
        @Size(max = 100)
        @Pattern(regexp = "^$|^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$",
                message = "upiId must be a valid UPI VPA")
        String upiId,
        Boolean deleteLocalAfterPrint,
        @Size(max = 120) String upiPayeeName,
        Boolean acceptsCash,
        Boolean acceptsUpi
) {
    public UpdateShopSettingsRequest(
            List<String> supportedPaperSizes,
            Long pricePerPageBwMinor,
            Long pricePerPageColorMinor,
            Integer duplexDiscountPercent,
            Integer maxFileSizeMb,
            Integer maxPagesPerJob,
            String upiId,
            Boolean deleteLocalAfterPrint
    ) {
        this(supportedPaperSizes, pricePerPageBwMinor, pricePerPageColorMinor,
                duplexDiscountPercent, maxFileSizeMb, maxPagesPerJob, upiId,
                deleteLocalAfterPrint, null, null, null);
    }
}
