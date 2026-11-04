package com.pulkit.tap2print.auth;

import com.pulkit.tap2print.MongoTestBase;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.auth.dto.RefreshRequest;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class RefreshTokenIntegrationTest extends MongoTestBase {

    @Test
    void rotationReturnsFreshTokens() throws Exception {
        AuthResponse initial = registerUser("rotate@example.com", Role.CUSTOMER);

        AuthResponse rotated = refresh(initial.refreshToken());

        assertThat(rotated.accessToken()).isNotBlank();
        assertThat(rotated.refreshToken()).isNotBlank();
        assertThat(rotated.refreshToken()).isNotEqualTo(initial.refreshToken());
    }

    @Test
    void oldTokenIsRejectedAfterRotation() throws Exception {
        AuthResponse initial = registerUser("old@example.com", Role.CUSTOMER);
        refresh(initial.refreshToken());

        expectRefreshUnauthorized(initial.refreshToken());
    }

    @Test
    void reusingRevokedTokenRevokesWholeFamily() throws Exception {
        AuthResponse initial = registerUser("reuse@example.com", Role.CUSTOMER);
        AuthResponse rotated = refresh(initial.refreshToken());

        expectRefreshUnauthorized(initial.refreshToken());
        expectRefreshUnauthorized(rotated.refreshToken());
    }

    @Test
    void expiredRefreshTokenIsRejected() throws Exception {
        AuthResponse initial = registerUser("expired-refresh@example.com", Role.CUSTOMER);
        ((MutableClock) clock).advance(Duration.ofDays(31));

        expectRefreshUnauthorized(initial.refreshToken());
    }

    @Test
    void logoutRevokesFamily() throws Exception {
        AuthResponse initial = registerUser("logout@example.com", Role.CUSTOMER);

        mockMvc.perform(post("/api/v1/auth/logout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RefreshRequest(initial.refreshToken()))))
                .andExpect(status().isNoContent());

        expectRefreshUnauthorized(initial.refreshToken());
    }

    private AuthResponse refresh(String refreshToken) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RefreshRequest(refreshToken))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(), AuthResponse.class);
    }

    private void expectRefreshUnauthorized(String refreshToken) throws Exception {
        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RefreshRequest(refreshToken))))
                .andExpect(status().isUnauthorized());
    }
}
