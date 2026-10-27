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
public class JobClaim {

    private String deviceId;

    private String attemptId;

    private Instant claimedAt;

    private Instant leaseExpiresAt;
}
