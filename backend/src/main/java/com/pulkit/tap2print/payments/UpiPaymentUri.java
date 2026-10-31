package com.pulkit.tap2print.payments;

import com.pulkit.tap2print.shops.Shop;
import com.pulkit.tap2print.shops.ShopSettings;
import org.springframework.util.StringUtils;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Builds server-authoritative UPI deep links. Never accepts amounts or payee data from clients. */
public final class UpiPaymentUri {

    private UpiPaymentUri() {
    }

    public static String payeeName(Shop shop) {
        ShopSettings settings = shop == null ? null : shop.getSettings();
        if (settings != null && StringUtils.hasText(settings.getUpiPayeeName())) {
            return settings.getUpiPayeeName().trim();
        }
        return shop == null || shop.getName() == null ? "Tap2Print shop" : shop.getName();
    }

    public static boolean hasUpiId(Shop shop) {
        return shop != null && shop.getSettings() != null
                && StringUtils.hasText(shop.getSettings().getUpiId());
    }

    public static boolean upiEnabled(Shop shop) {
        return hasUpiId(shop) && shop.getSettings().isAcceptsUpi();
    }

    public static boolean cashEnabled(Shop shop) {
        return shop != null && (shop.getSettings() == null || shop.getSettings().isAcceptsCash());
    }

    public static String build(Shop shop, long amountMinor, String note) {
        if (!hasUpiId(shop)) {
            return null;
        }
        String upiId = shop.getSettings().getUpiId().trim();
        String amount = String.format(Locale.ROOT, "%d.%02d",
                Math.max(amountMinor, 0) / 100, Math.max(amountMinor, 0) % 100);
        String shortNote = shortNote(note);
        return "upi://pay?pa=" + encode(upiId)
                + "&pn=" + encode(payeeName(shop))
                + "&am=" + encode(amount)
                + "&cu=INR"
                + "&tn=" + encode(shortNote);
    }

    private static String shortNote(String note) {
        if (!StringUtils.hasText(note)) {
            return "Tap2Print";
        }
        String trimmed = note.trim();
        return trimmed.length() <= 24 ? trimmed : trimmed.substring(0, 24);
    }

    private static String encode(String value) {
        return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }
}
