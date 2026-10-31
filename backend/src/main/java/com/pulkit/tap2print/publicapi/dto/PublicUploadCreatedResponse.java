package com.pulkit.tap2print.publicapi.dto;

import java.util.List;

public record PublicUploadCreatedResponse(
        String jobId,
        String uploadUrl,
        String uploadToken,
        long expiresInSeconds,
        List<PublicUploadPartUpload> uploads
) {
    public PublicUploadCreatedResponse(
            String jobId,
            String uploadUrl,
            String uploadToken,
            long expiresInSeconds
    ) {
        this(jobId, uploadUrl, uploadToken, expiresInSeconds, null);
    }

    public record PublicUploadPartUpload(
            int index,
            String uploadUrl,
            long expiresInSeconds
    ) {}
}
