package com.pulkit.tap2print.common;

import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;

import java.util.function.Supplier;

/**
 * Retries short units of work that lost a MongoDB write race. The work must be safe to run again
 * from the beginning (all callers reload state inside the retried operation).
 */
@Component
public class RetryExecutor {

    private static final int MAX_ATTEMPTS = 50;

    public <T> T execute(Supplier<T> work) {
        int attempt = 0;
        while (true) {
            attempt++;
            try {
                return work.get();
            } catch (DuplicateKeyException e) {
                throw e;
            } catch (RetryableOperationException e) {
                if (attempt >= MAX_ATTEMPTS) {
                    throw e;
                }
                sleep(attempt);
            } catch (DataAccessException e) {
                if (attempt >= MAX_ATTEMPTS) {
                    throw e;
                }
                sleep(attempt);
            }
        }
    }

    public void execute(Runnable work) {
        execute(() -> {
            work.run();
            return null;
        });
    }

    private void sleep(int attempt) {
        try {
            Thread.sleep(Math.min(5L * attempt, 50L));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new RetryableOperationException("Interrupted while waiting to retry");
        }
    }
}
