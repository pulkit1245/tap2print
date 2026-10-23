package com.pulkit.tap2print.audit;

public enum AuditEventType {
    CLAIM,
    COMPLETE,
    FAIL,
    REPRINT,
    DELETE_NOW,
    DEVICE_REVOKE,
    QR_CREATE,
    PAYMENT_METHOD,
    PAYMENT_SUBMITTED,
    PAYMENT_MARK_PAID,
    PAYMENT_RESET
}
