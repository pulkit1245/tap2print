package com.pulkit.tap2print.receipts;

import com.pulkit.tap2print.common.BadRequestException;
import com.pulkit.tap2print.printing.ColorMode;
import com.pulkit.tap2print.printing.PrintOptions;
import com.pulkit.tap2print.shops.ShopSettings;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PricingTest {

    private final PricingService pricingService = new PricingService();

    private final ShopSettings settings = ShopSettings.builder()
            .pricePerPageBwMinor(200L)
            .pricePerPageColorMinor(1000L)
            .duplexDiscountPercent(10)
            .build();

    @Test
    void fullDocumentUsesPageCount() {
        PrintOptions options = options(2, ColorMode.BW, false, null);
        int pages = pricingService.pagesToPrint(options, 5);
        assertThat(pages).isEqualTo(5);
        assertThat(pricingService.amountMinor(settings, options, pages)).isEqualTo(2_000L);
    }

    @Test
    void pageRangeCountsOnlySelectedPages() {
        PrintOptions options = options(1, ColorMode.BW, false, "1-3,5");
        int pages = pricingService.pagesToPrint(options, 10);
        assertThat(pages).isEqualTo(4);
        assertThat(pricingService.amountMinor(settings, options, pages)).isEqualTo(800L);
    }

    @Test
    void overlappingRangesCountUniquePages() {
        PrintOptions options = options(1, ColorMode.BW, false, "1-3,2-4");
        assertThat(pricingService.pagesToPrint(options, 10)).isEqualTo(4);
    }

    @Test
    void colorRateAndCopiesApply() {
        PrintOptions options = options(2, ColorMode.COLOR, false, null);
        int pages = 3;
        assertThat(pricingService.amountMinor(settings, options, pages)).isEqualTo(6_000L);
    }

    @Test
    void duplexDiscountAppliesAfterRateAndCopies() {
        PrintOptions options = options(2, ColorMode.BW, true, "1-4");
        int pages = pricingService.pagesToPrint(options, 10);
        assertThat(pages).isEqualTo(4);
        assertThat(pricingService.amountMinor(settings, options, pages)).isEqualTo(1_440L);
    }

    @Test
    void invalidRangesAreRejected() {
        assertThatThrownBy(() -> pricingService.pagesToPrint(
                options(1, ColorMode.BW, false, "0-2"), 5))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> pricingService.pagesToPrint(
                options(1, ColorMode.BW, false, "3-1"), 5))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> pricingService.pagesToPrint(
                options(1, ColorMode.BW, false, "6"), 5))
                .isInstanceOf(BadRequestException.class);
    }

    private PrintOptions options(int copies, ColorMode color, boolean duplex, String pageRange) {
        return PrintOptions.builder()
                .copies(copies)
                .color(color)
                .paperSize("A4")
                .duplex(duplex)
                .pageRange(pageRange)
                .build();
    }
}
