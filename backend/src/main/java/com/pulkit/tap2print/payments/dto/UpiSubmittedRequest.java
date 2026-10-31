package com.pulkit.tap2print.payments.dto;

import jakarta.validation.constraints.Size;

public record UpiSubmittedRequest(@Size(max = 64) String reference) {
}
