package com.pulkit.tap2print.printing;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class JobDocument {

    private String filenameSanitized;

    private String contentType;

    private long sizeBytes;

    private int pageCount;

    private String checksumSha256;

    private String objectKey;

    private CloudStatus cloudStatus;

    private Instant deletedAt;
}
