package com.pulkit.tap2print.devices;

import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.devices.dto.RegisterDeviceRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class DeviceController {

    private final DeviceService deviceService;

    @PostMapping("/shops/{id}/devices")
    public ResponseEntity<DeviceResponse> register(@AuthenticationPrincipal AuthPrincipal principal,
                                                   @PathVariable String id,
                                                   @Valid @RequestBody RegisterDeviceRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(deviceService.register(id, principal, req));
    }

    @GetMapping("/shops/{id}/devices")
    public PageResponse<DeviceResponse> list(@AuthenticationPrincipal AuthPrincipal principal,
                                             @PathVariable String id,
                                             @RequestParam(defaultValue = "0") int page,
                                             @RequestParam(defaultValue = "20") int size) {
        return deviceService.list(id, principal, page, size);
    }

    @PostMapping("/devices/{id}/heartbeat")
    public DeviceResponse heartbeat(@AuthenticationPrincipal AuthPrincipal principal,
                                    @PathVariable String id) {
        return deviceService.heartbeat(id, principal);
    }

    @DeleteMapping("/shops/{id}/devices/{deviceId}")
    public ResponseEntity<Void> revoke(@AuthenticationPrincipal AuthPrincipal principal,
                                       @PathVariable String id,
                                       @PathVariable String deviceId) {
        deviceService.revoke(id, principal, deviceId);
        return ResponseEntity.noContent().build();
    }
}
