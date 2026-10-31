package com.pulkit.tap2print.publicapi.dto;

import com.pulkit.tap2print.printing.JobStatus;

import java.time.Instant;

public record PublicTimelineEntry(JobStatus status, Instant at) {
}
