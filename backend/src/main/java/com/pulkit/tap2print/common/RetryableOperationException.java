package com.pulkit.tap2print.common;

public class RetryableOperationException extends RuntimeException {

    public RetryableOperationException(String message) {
        super(message);
    }
}
