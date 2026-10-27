package com.pulkit.tap2print.events;

import com.pulkit.tap2print.shops.ShopAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;

import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
@RequiredArgsConstructor
public class ShopEventStreamService {

    private final ShopEventService shopEventService;
    private final EventBroadcaster broadcaster;
    private final ShopAccessService shopAccessService;
    private final ObjectMapper objectMapper;
    private final ScheduledExecutorService eventHeartbeatScheduler;

    private final Set<StreamSession> sessions = ConcurrentHashMap.newKeySet();

    @Value("${app.events.heartbeat-ms:25000}")
    private long heartbeatMs;

    @Value("${app.events.stream-timeout-ms:1800000}")
    private long streamTimeoutMs;

    public SseEmitter stream(String shopId, String userId, Long since, String lastEventId) {
        shopAccessService.requireMember(shopId, userId);
        long effectiveSince = resolveSince(since, lastEventId);

        SseEmitter emitter = new SseEmitter(streamTimeoutMs);
        StreamSession session = new StreamSession(emitter, effectiveSince);
        sessions.add(session);

        session.registration = broadcaster.subscribe(shopId,
                event -> {
                    if (!session.offerLive(event)) {
                        close(session);
                    }
                });
        session.heartbeat = eventHeartbeatScheduler.scheduleAtFixedRate(
                () -> {
                    if (!session.heartbeat()) {
                        close(session);
                    }
                },
                heartbeatMs, heartbeatMs, TimeUnit.MILLISECONDS);

        emitter.onCompletion(() -> close(session));
        emitter.onTimeout(() -> close(session));
        emitter.onError(throwable -> close(session));

        try {
            for (ShopEvent event : shopEventService.replayAll(shopId, effectiveSince)) {
                session.replay(event);
            }
            session.finishReplay();
            if (!session.isActive()) {
                close(session);
            }
        } catch (RuntimeException e) {
            close(session);
            emitter.completeWithError(e);
        }
        return emitter;
    }

    private void close(StreamSession session) {
        if (!session.closed.compareAndSet(false, true)) {
            return;
        }
        sessions.remove(session);
        session.stop();
        try {
            session.emitter.complete();
        } catch (RuntimeException ignored) {
            // The connection is already gone.
        }
    }

    private long resolveSince(Long since, String lastEventId) {
        long value = since == null ? 0L : Math.max(since, 0L);
        if (lastEventId != null && !lastEventId.isBlank()) {
            try {
                value = Math.max(value, Long.parseLong(lastEventId.trim()));
            } catch (NumberFormatException ignored) {
                // Ignore a malformed resume header and fall back to `since`.
            }
        }
        return Math.max(value, 0L);
    }

    private final class StreamSession {

        private final SseEmitter emitter;
        private final AtomicBoolean closed = new AtomicBoolean();
        private final TreeMap<Long, ShopEvent> buffered = new TreeMap<>();
        private boolean replaying = true;
        private boolean active = true;
        private long lastSent;
        private EventBroadcaster.Registration registration;
        private ScheduledFuture<?> heartbeat;

        private StreamSession(SseEmitter emitter, long since) {
            this.emitter = emitter;
            this.lastSent = since;
        }

        synchronized boolean offerLive(ShopEvent event) {
            if (!active) {
                return false;
            }
            if (event.getSeq() <= lastSent) {
                return true;
            }
            if (replaying) {
                buffered.put(event.getSeq(), event);
                return true;
            }
            return send(event);
        }

        synchronized void replay(ShopEvent event) {
            if (!active) {
                return;
            }
            send(event);
        }

        synchronized void finishReplay() {
            if (!active || !replaying) {
                return;
            }
            replaying = false;
            for (ShopEvent event : buffered.values()) {
                if (!active) {
                    break;
                }
                send(event);
            }
            buffered.clear();
        }

        synchronized boolean heartbeat() {
            if (!active) {
                return false;
            }
            try {
                emitter.send(SseEmitter.event().comment("heartbeat"));
                return true;
            } catch (Exception e) {
                active = false;
                return false;
            }
        }

        boolean isActive() {
            return active;
        }

        void stop() {
            active = false;
            if (heartbeat != null) {
                heartbeat.cancel(false);
            }
            if (registration != null) {
                registration.close();
            }
        }

        private boolean send(ShopEvent event) {
            if (event.getSeq() <= lastSent) {
                return true;
            }
            try {
                String json = objectMapper.writeValueAsString(shopEventService.toResponse(event));
                emitter.send(SseEmitter.event()
                        .id(Long.toString(event.getSeq()))
                        .name(event.getType().name())
                        .data(json, MediaType.APPLICATION_JSON));
                lastSent = event.getSeq();
                return true;
            } catch (Exception e) {
                active = false;
                return false;
            }
        }
    }
}
