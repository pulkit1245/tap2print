package com.pulkit.tap2print.printing.dto;

public record WalkInJobCreatedResponse(
        PrintingJobResponse job,
        String pickupCode
) {}
