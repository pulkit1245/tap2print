package com.pulkit.tap2print.events;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.events.dto.ShopEventResponse;
import com.pulkit.tap2print.printing.PrintingTestBase;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = {
        "app.events.stream-timeout-ms=400",
        "app.events.heartbeat-ms=100"
})
class EventStreamTest extends PrintingTestBase {

    @Test
    void replayAfterSeqHasNoDuplicatesAndRestRebuildsState() throws Exception {
        AuthResponse owner = registerUser("events1@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Events Shop");
        createDefaultJob(owner, shop.id(), "events-job-1");
        createDefaultJob(owner, shop.id(), "events-job-2");
        createDefaultJob(owner, shop.id(), "events-job-3");

        List<ShopEventResponse> all = events(owner, shop.id(), 0);
        assertThat(all).isNotEmpty();
        assertThat(all).extracting(ShopEventResponse::type)
                .contains(ShopEventType.JOB_CREATED, ShopEventType.JOB_QUEUED);
        assertThat(all.stream().map(ShopEventResponse::seq).collect(Collectors.toList()))
                .isSorted();
        assertThat(Set.copyOf(all.stream().map(ShopEventResponse::seq).toList()))
                .hasSize(all.size());

        long since = all.get(2).seq();
        List<ShopEventResponse> after = events(owner, shop.id(), since);
        assertThat(after).isNotEmpty();
        assertThat(after).allMatch(event -> event.seq() > since);
        assertThat(after.get(0).seq()).isEqualTo(since + 1);
        assertThat(after.stream().map(ShopEventResponse::seq).distinct().count())
                .isEqualTo(after.size());

        mockMvc.perform(get("/api/v1/shops/{id}/printing-jobs", shop.id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(3));
    }

    @Test
    void claimCompleteAndDeviceRevokeAreRecordedInOrder() throws Exception {
        AuthResponse owner = registerUser("events2@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Events Lifecycle Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Events Device");
        WalkInJobCreatedResponse created = createDefaultJob(owner, shop.id(), "events-job-4");
        ClaimResponse claim = claim(owner, created.job().id(), device.id());
        complete(owner, claim.attemptId(), "Printer", "events-complete-1");

        mockMvc.perform(delete("/api/v1/shops/{id}/devices/{deviceId}", shop.id(), device.id())
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isNoContent());

        List<ShopEventResponse> all = events(owner, shop.id(), 0);
        assertThat(all).extracting(ShopEventResponse::type)
                .contains(ShopEventType.JOB_CLAIMED, ShopEventType.JOB_PRINTED,
                        ShopEventType.DEVICE_REVOKED);

        long last = all.get(all.size() - 1).seq();
        assertThat(all.stream().map(ShopEventResponse::seq).distinct().count())
                .isEqualTo(all.size());
        assertThat(last).isEqualTo(all.size());
    }

    @Test
    void sseStreamReplaysMissedEventsAndIsProtectedByJwt() throws Exception {
        AuthResponse owner = registerUser("events3@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Events SSE Shop");
        createDefaultJob(owner, shop.id(), "events-job-5");

        mockMvc.perform(get("/api/v1/shops/{id}/events/stream", shop.id())
                        .accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(status().isUnauthorized());

        MvcResult result = mockMvc.perform(get("/api/v1/shops/{id}/events/stream", shop.id())
                        .header("Authorization", bearer(owner))
                        .header("Last-Event-ID", "0")
                        .accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andReturn();

        Thread.sleep(300);
        String body = result.getResponse().getContentAsString();
        assertThat(body).contains("JOB_CREATED").contains("JOB_QUEUED");
    }

    private List<ShopEventResponse> events(AuthResponse owner, String shopId, long since)
            throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/shops/{id}/events", shopId)
                        .header("Authorization", bearer(owner))
                        .param("since", Long.toString(since)))
                .andExpect(status().isOk())
                .andReturn();
        return Arrays.asList(objectMapper.readValue(
                result.getResponse().getContentAsString(), ShopEventResponse[].class));
    }
}
