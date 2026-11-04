package com.pulkit.tap2print.receipts;

import com.pulkit.tap2print.MongoTestBase;
import com.pulkit.tap2print.support.TestClockConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestClockConfig.class)
class ReceiptNumberTest extends MongoTestBase {

    @Autowired
    private ReceiptNumberService receiptNumberService;

    @Test
    void fiftyParallelAllocationsAreUnique() throws Exception {
        int threads = 50;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<String>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                return receiptNumberService.next("counter-shop");
            }));
        }
        ready.await(10, TimeUnit.SECONDS);
        start.countDown();

        Set<String> numbers = ConcurrentHashMap.newKeySet();
        for (Future<String> future : futures) {
            numbers.add(future.get(30, TimeUnit.SECONDS));
        }
        pool.shutdownNow();

        assertThat(numbers).hasSize(threads);
        assertThat(numbers).allMatch(number -> number.matches("R-\\d{6}"));
    }
}
