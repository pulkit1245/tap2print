package com.pulkit.tap2print.printing.dto;

import com.pulkit.tap2print.printing.CloudStatus;

public record JobDocumentResponse(
        String filenameSanitized,
        String contentType,
        long sizeBytes,
        int pageCount,
        CloudStatus cloudStatus
) {}
