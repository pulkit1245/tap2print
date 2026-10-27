package com.pulkit.tap2print.printing;

import java.util.Set;

public enum JobStatus {
    CREATED,
    UPLOADING,
    UPLOAD_FAILED,
    SCHEDULED,
    QUEUED,
    PRINTING,
    PRINT_FAILED,
    PRINTED,
    CANCELLED,
    EXPIRED;

    private Set<JobStatus> allowedTargets() {
        return switch (this) {
            case CREATED -> Set.of(UPLOADING, UPLOAD_FAILED, CANCELLED);
            case UPLOADING -> Set.of(QUEUED, SCHEDULED, UPLOAD_FAILED, CANCELLED);
            case UPLOAD_FAILED -> Set.of(UPLOADING, CANCELLED);
            case SCHEDULED -> Set.of(QUEUED, CANCELLED, EXPIRED);
            case QUEUED -> Set.of(PRINTING, CANCELLED, EXPIRED);
            case PRINTING -> Set.of(PRINTED, PRINT_FAILED);
            case PRINT_FAILED -> Set.of(QUEUED, CANCELLED, EXPIRED);
            case PRINTED -> Set.of(EXPIRED);
            case CANCELLED, EXPIRED -> Set.of();
        };
    }

    public boolean canTransitionTo(JobStatus target) {
        return target != null && allowedTargets().contains(target);
    }
}
