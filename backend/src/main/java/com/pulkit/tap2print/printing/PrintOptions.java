package com.pulkit.tap2print.printing;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PrintOptions {

    private int copies;

    private ColorMode color;

    private String paperSize;

    private boolean duplex;

    private String pageRange;
}
