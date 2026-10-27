package com.pulkit.tap2print.receipts;

import com.pulkit.tap2print.common.BadRequestException;
import com.pulkit.tap2print.printing.ColorMode;
import com.pulkit.tap2print.printing.PrintOptions;
import com.pulkit.tap2print.shops.ShopSettings;
import org.springframework.stereotype.Service;

@Service
public class PricingService {

    public int pagesToPrint(PrintOptions options, int pageCount) {
        if (pageCount < 1) {
            throw new BadRequestException("pageCount must be at least 1");
        }
        String range = options.getPageRange();
        if (range == null || range.isBlank()) {
            return pageCount;
        }

        boolean[] selected = new boolean[pageCount + 1];
        int count = 0;
        for (String rawPart : range.split(",", -1)) {
            String part = rawPart.trim();
            if (part.isEmpty()) {
                throw new BadRequestException("Invalid pageRange");
            }
            if (part.contains("-")) {
                String[] bounds = part.split("-", -1);
                if (bounds.length != 2) {
                    throw new BadRequestException("Invalid pageRange");
                }
                int start = parsePage(bounds[0], pageCount);
                int end = parsePage(bounds[1], pageCount);
                if (start > end) {
                    throw new BadRequestException("Invalid pageRange");
                }
                for (int page = start; page <= end; page++) {
                    if (!selected[page]) {
                        selected[page] = true;
                        count++;
                    }
                }
            } else {
                int page = parsePage(part, pageCount);
                if (!selected[page]) {
                    selected[page] = true;
                    count++;
                }
            }
        }
        if (count == 0) {
            throw new BadRequestException("Invalid pageRange");
        }
        return count;
    }

    public long amountMinor(ShopSettings settings, PrintOptions options, int pagesToPrint) {
        long rate = options.getColor() == ColorMode.COLOR
                ? settings.getPricePerPageColorMinor()
                : settings.getPricePerPageBwMinor();
        long amount = (long) pagesToPrint * options.getCopies() * rate;
        if (options.isDuplex()) {
            amount = amount * (100L - settings.getDuplexDiscountPercent()) / 100L;
        }
        return amount;
    }

    private int parsePage(String value, int pageCount) {
        try {
            int page = Integer.parseInt(value.trim());
            if (page < 1 || page > pageCount) {
                throw new BadRequestException("Invalid pageRange");
            }
            return page;
        } catch (NumberFormatException e) {
            throw new BadRequestException("Invalid pageRange");
        }
    }
}
