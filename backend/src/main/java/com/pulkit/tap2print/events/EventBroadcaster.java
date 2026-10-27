package com.pulkit.tap2print.events;

import java.util.function.Consumer;

public interface EventBroadcaster {

    void publish(ShopEvent event);

    Registration subscribe(String shopId, Consumer<ShopEvent> listener);

    interface Registration extends AutoCloseable {

        @Override
        void close();
    }
}
