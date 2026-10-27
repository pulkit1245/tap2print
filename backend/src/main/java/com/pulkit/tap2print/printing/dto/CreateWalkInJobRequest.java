package com.pulkit.tap2print.printing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateWalkInJobRequest(
        @Size(max = 60) String customerLabel,
        @NotNull @Valid PrintOptionsRequest options,
        @NotNull @Valid JobDocumentRequest document
) {}
