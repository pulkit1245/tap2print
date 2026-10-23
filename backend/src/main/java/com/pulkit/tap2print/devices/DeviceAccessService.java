package com.pulkit.tap2print.devices;

import com.pulkit.tap2print.common.ForbiddenException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.Objects;

@Service
@RequiredArgsConstructor
public class DeviceAccessService {

    private final DeviceRepository deviceRepository;

    /**
     * A device is usable only when it exists, is not revoked, belongs to the given shop and is
     * owned by the given user. All failures are reported as the same 403 so nothing is leaked.
     */
    public Device requireUsable(String deviceId, String userId, String shopId) {
        Device device = deviceRepository.findById(deviceId)
                .orElseThrow(() -> new ForbiddenException("Device not accessible"));
        if (device.getRevokedAt() != null
                || !Objects.equals(device.getUserId(), userId)
                || !Objects.equals(device.getShopId(), shopId)) {
            throw new ForbiddenException("Device not accessible");
        }
        return device;
    }
}
