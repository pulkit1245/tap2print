package com.pulkit.tap2print.printing.dto;

import com.pulkit.tap2print.printing.ColorMode;

public record JobOptionsResponse(
        int copies,
        ColorMode color,
        String paperSize,
        boolean duplex,
        String pageRange
) {}
