package com.pulkit.tap2print.devices;

import com.pulkit.tap2print.MongoTestBase;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.devices.dto.RegisterDeviceRequest;
import com.pulkit.tap2print.shops.dto.CreateShopRequest;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class DeviceIntegrationTest extends MongoTestBase {

    @Test
    void registerAndListDevices() throws Exception {
        AuthResponse owner = registerUser("devowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Device Shop");

        DeviceResponse device = registerDevice(owner, shop.id(), "Counter PC");
        assertThat(device.shopId()).isEqualTo(shop.id());
        assertThat(device.revokedAt()).isNull();

        mockMvc.perform(get("/api/v1/shops/{id}/devices", shop.id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(device.id()));
    }

    @Test
    void heartbeatUpdatesLastSeen() throws Exception {
        AuthResponse owner = registerUser("beat@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Beat Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Beat PC");

        ((MutableClock) clock).advance(Duration.ofMinutes(5));

        MvcResult result = mockMvc.perform(post("/api/v1/devices/{id}/heartbeat", device.id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andReturn();
        DeviceResponse beaten = objectMapper.readValue(
                result.getResponse().getContentAsString(), DeviceResponse.class);
        assertThat(beaten.lastSeenAt()).isAfter(device.createdAt());
    }

    @Test
    void revokedDeviceIsRejected() throws Exception {
        AuthResponse owner = registerUser("revoke@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Revoke Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Revoke PC");

        mockMvc.perform(delete("/api/v1/shops/{id}/devices/{deviceId}", shop.id(), device.id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/v1/devices/{id}/heartbeat", device.id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isForbidden());
    }

    @Test
    void crossShopDeviceAccessIsRejected() throws Exception {
        AuthResponse ownerA = registerUser("ownera@example.com", Role.SHOPKEEPER);
        ShopResponse shopA = createShop(ownerA, "Shop A");
        DeviceResponse deviceA = registerDevice(ownerA, shopA.id(), "Device A");

        AuthResponse ownerB = registerUser("ownerb@example.com", Role.SHOPKEEPER);
        ShopResponse shopB = createShop(ownerB, "Shop B");

        mockMvc.perform(delete("/api/v1/shops/{id}/devices/{deviceId}", shopB.id(), deviceA.id())
                        .header("Authorization", bearer(ownerB)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/devices/{id}/heartbeat", deviceA.id())
                        .header("Authorization", bearer(ownerB)))
                .andExpect(status().isForbidden());
    }

    @Test
    void nonMemberCannotRegisterDevice() throws Exception {
        AuthResponse owner = registerUser("ownerx@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Private Shop");
        AuthResponse outsider = registerUser("outsiderx@example.com", Role.SHOPKEEPER);

        mockMvc.perform(post("/api/v1/shops/{id}/devices", shop.id())
                        .header("Authorization", bearer(outsider))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RegisterDeviceRequest(Platform.WINDOWS, "Outsider",
                                null))))
                .andExpect(status().isForbidden());
    }

    private ShopResponse createShop(AuthResponse owner, String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops")
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new CreateShopRequest(name, "Addr", "999", null))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(), ShopResponse.class);
    }

    private DeviceResponse registerDevice(AuthResponse owner, String shopId, String name)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops/{id}/devices", shopId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RegisterDeviceRequest(Platform.WINDOWS, name, "push-token"))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(), DeviceResponse.class);
    }
}
