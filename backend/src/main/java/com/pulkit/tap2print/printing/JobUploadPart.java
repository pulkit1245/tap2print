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
public class JobUploadPart {

    private String objectKey;

    private String filenameSanitized;

    private String contentType;

    private long sizeBytes;
}
