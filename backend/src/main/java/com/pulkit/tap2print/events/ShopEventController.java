package com.pulkit.tap2print.events;

import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.events.dto.ShopEventResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ShopEventController {

    private final ShopEventService shopEventService;
    private final ShopEventStreamService shopEventStreamService;

    @GetMapping("/shops/{id}/events")
    public List<ShopEventResponse> list(@AuthenticationPrincipal AuthPrincipal principal,
                                        @PathVariable String id,
                                        @RequestParam(defaultValue = "0") long since) {
        return shopEventService.list(id, principal.userId(), since);
    }

    @GetMapping(value = "/shops/{id}/events/stream",
            produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@AuthenticationPrincipal AuthPrincipal principal,
                             @PathVariable String id,
                             @RequestParam(required = false) Long since,
                             @RequestHeader(value = "Last-Event-ID", required = false)
                             String lastEventId) {
        return shopEventStreamService.stream(id, principal.userId(), since, lastEventId);
    }
}
