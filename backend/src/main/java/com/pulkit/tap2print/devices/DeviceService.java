package com.pulkit.tap2print.devices;

import com.pulkit.tap2print.audit.AuditEventType;
import com.pulkit.tap2print.audit.AuditService;
import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.common.ForbiddenException;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.devices.dto.RegisterDeviceRequest;
import com.pulkit.tap2print.events.ShopEventService;
import com.pulkit.tap2print.events.ShopEventType;
import com.pulkit.tap2print.shops.ShopAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class DeviceService {

    private final DeviceRepository deviceRepository;
    private final DeviceAccessService deviceAccessService;
    private final ShopAccessService shopAccessService;
    private final ShopEventService shopEventService;
    private final AuditService auditService;
    private final Clock clock;

    public DeviceResponse register(String shopId, AuthPrincipal principal, RegisterDeviceRequest req) {
        shopAccessService.requireMember(shopId, principal.userId());
        Instant now = Instant.now(clock);
        Device device = Device.builder()
                .shopId(shopId)
                .userId(principal.userId())
                .platform(req.platform())
                .name(req.name().trim())
                .pushToken(req.pushToken())
                .lastSeenAt(now)
                .createdAt(now)
                .build();
        return toResponse(deviceRepository.save(device));
    }

    public PageResponse<DeviceResponse> list(String shopId, AuthPrincipal principal, int page, int size) {
        shopAccessService.requireMember(shopId, principal.userId());
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        Page<Device> devices = deviceRepository.findByShopId(shopId,
                PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt")));
        return PageResponse.of(devices, this::toResponse);
    }

    public DeviceResponse heartbeat(String deviceId, AuthPrincipal principal) {
        Device existing = deviceRepository.findById(deviceId)
                .orElseThrow(() -> new ForbiddenException("Device not accessible"));
        Device device = deviceAccessService.requireUsable(deviceId, principal.userId(),
                existing.getShopId());
        shopAccessService.requireMember(device.getShopId(), principal.userId());

        device.setLastSeenAt(Instant.now(clock));
        return toResponse(deviceRepository.save(device));
    }

    @Transactional
    public void revoke(String shopId, AuthPrincipal principal, String deviceId) {
        shopAccessService.requireOwner(shopId, principal.userId());
        Device device = deviceRepository.findById(deviceId)
                .orElseThrow(() -> new ForbiddenException("Device not accessible"));
        if (!device.getShopId().equals(shopId)) {
            throw new ForbiddenException("Device not accessible");
        }
        if (device.getRevokedAt() == null) {
            device.setRevokedAt(Instant.now(clock));
            deviceRepository.save(device);
            shopEventService.record(shopId, ShopEventType.DEVICE_REVOKED, null);
            auditService.record(shopId, principal.userId(), deviceId,
                    AuditEventType.DEVICE_REVOKE, Map.of("deviceId", deviceId));
        }
    }

    private DeviceResponse toResponse(Device device) {
        return new DeviceResponse(
                device.getId(),
                device.getShopId(),
                device.getUserId(),
                device.getPlatform(),
                device.getName(),
                device.getPushToken(),
                device.getLastSeenAt(),
                device.getCreatedAt(),
                device.getRevokedAt());
    }
}
