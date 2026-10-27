package com.pulkit.tap2print.events;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/**
 * Single-instance broadcaster. A Redis implementation can replace this without changing callers:
 * events are only hints, REST reads remain the source of truth.
 */
@Component
public class InMemoryEventBroadcaster implements EventBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(InMemoryEventBroadcaster.class);

    private final ConcurrentHashMap<String, CopyOnWriteArrayList<Consumer<ShopEvent>>> listeners =
            new ConcurrentHashMap<>();

    @Override
    public void publish(ShopEvent event) {
        List<Consumer<ShopEvent>> shopListeners = listeners.get(event.getShopId());
        if (shopListeners == null) {
            return;
        }
        for (Consumer<ShopEvent> listener : shopListeners) {
            try {
                listener.accept(event);
            } catch (RuntimeException e) {
                log.warn("Shop event listener failed for shop {}: {}", event.getShopId(),
                        e.getClass().getSimpleName());
            }
        }
    }

    @Override
    public Registration subscribe(String shopId, Consumer<ShopEvent> listener) {
        CopyOnWriteArrayList<Consumer<ShopEvent>> shopListeners =
                listeners.computeIfAbsent(shopId, key -> new CopyOnWriteArrayList<>());
        shopListeners.add(listener);
        return () -> {
            shopListeners.remove(listener);
            if (shopListeners.isEmpty()) {
                listeners.remove(shopId, shopListeners);
            }
        };
    }
}
