package com.pulkit.tap2print.events;

public enum ShopEventType {
    JOB_CREATED,
    JOB_QUEUED,
    JOB_CLAIMED,
    JOB_PRINTED,
    JOB_FAILED,
    JOB_REQUEUED,
    JOB_CANCELLED,
    JOB_EXPIRED,
    DEVICE_REVOKED,
    PAYMENT_UPDATED
}
