package com.pulkit.tap2print.ratelimit;

import com.pulkit.tap2print.common.ApiError;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;

@Component
@RequiredArgsConstructor
public class PublicRateLimitFilter extends OncePerRequestFilter {

    private static final String PUBLIC_PREFIX = "/api/v1/public/";

    private final PublicRateLimiter rateLimiter;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith(PUBLIC_PREFIX);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain)
            throws ServletException, IOException {
        PublicRateLimiter.Decision decision =
                rateLimiter.check(clientIp(request), token(request));
        if (!decision.allowed()) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setHeader("Retry-After",
                    String.valueOf(Math.max(decision.retryAfterSeconds(), 1)));
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            objectMapper.writeValue(response.getOutputStream(),
                    new ApiError(Instant.now(clock), HttpStatus.TOO_MANY_REQUESTS.value(),
                            "RATE_LIMITED", "Too many requests", request.getRequestURI()));
            return;
        }
        filterChain.doFilter(request, response);
    }

    private String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (StringUtils.hasText(forwarded)) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    private String token(HttpServletRequest request) {
        String uri = request.getRequestURI();
        int qr = uri.indexOf("/qr/");
        if (qr >= 0) {
            return segmentAfter(uri, qr + "/qr/".length());
        }
        int track = uri.indexOf("/track/");
        if (track >= 0) {
            return segmentAfter(uri, track + "/track/".length());
        }
        String uploadToken = request.getHeader("X-Upload-Token");
        return StringUtils.hasText(uploadToken) ? uploadToken : null;
    }

    private String segmentAfter(String uri, int start) {
        String rest = uri.substring(start);
        int slash = rest.indexOf('/');
        return slash < 0 ? rest : rest.substring(0, slash);
    }
}
