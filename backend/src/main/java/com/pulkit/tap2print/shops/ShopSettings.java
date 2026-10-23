package com.pulkit.tap2print.shops;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ShopSettings {

    @Builder.Default
    private List<String> supportedPaperSizes = new ArrayList<>(List.of("A4"));

    @Builder.Default
    private long pricePerPageBwMinor = 200L;

    @Builder.Default
    private long pricePerPageColorMinor = 1000L;

    @Builder.Default
    private int duplexDiscountPercent = 0;

    @Builder.Default
    private int maxFileSizeMb = 25;

    @Builder.Default
    private int maxPagesPerJob = 200;

    private String upiId;

    private String upiPayeeName;

    @Builder.Default
    private boolean acceptsCash = true;

    @Builder.Default
    private boolean acceptsUpi = true;

    @Builder.Default
    private boolean deleteLocalAfterPrint = true;
}
