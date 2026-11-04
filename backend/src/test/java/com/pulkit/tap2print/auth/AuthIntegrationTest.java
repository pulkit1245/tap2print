package com.pulkit.tap2print.auth;

import com.pulkit.tap2print.MongoTestBase;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.auth.dto.LoginRequest;
import com.pulkit.tap2print.auth.dto.RegisterRequest;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import com.pulkit.tap2print.users.User;
import com.pulkit.tap2print.users.UserStatus;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;

import java.time.Duration;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class AuthIntegrationTest extends MongoTestBase {

    @Test
    void registerReturns201WithTokens() throws Exception {
        RegisterRequest request = new RegisterRequest("Owner@Example.com", "password123",
                "Owner", Role.SHOPKEEPER);

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.user.email").value("owner@example.com"))
                .andExpect(jsonPath("$.user.role").value("SHOPKEEPER"));
    }

    @Test
    void duplicateEmailReturns409() throws Exception {
        registerUser("dupe@example.com", Role.CUSTOMER);

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RegisterRequest("dupe@example.com", "password123",
                                "Dupe", Role.CUSTOMER))))
                .andExpect(status().isConflict());
    }

    @Test
    void shortPasswordReturns400() throws Exception {
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RegisterRequest("short@example.com", "short",
                                "Short", Role.CUSTOMER))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void wrongPasswordReturns401() throws Exception {
        registerUser("login@example.com", Role.CUSTOMER);

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new LoginRequest("login@example.com", "wrong-password"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void missingTokenReturns401() throws Exception {
        mockMvc.perform(get("/api/v1/users/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void tamperedTokenReturns401() throws Exception {
        AuthResponse auth = registerUser("tamper@example.com", Role.CUSTOMER);
        String token = auth.accessToken();
        char last = token.charAt(token.length() - 1);
        String tampered = token.substring(0, token.length() - 1) + (last == 'a' ? 'b' : 'a');

        mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + tampered))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void expiredTokenReturns401() throws Exception {
        AuthResponse auth = registerUser("expired@example.com", Role.CUSTOMER);
        ((MutableClock) clock).advance(Duration.ofMinutes(16));

        mockMvc.perform(get("/api/v1/users/me").header("Authorization", bearer(auth)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void disabledUserCannotLogin() throws Exception {
        registerUser("disabled@example.com", Role.CUSTOMER);
        User user = userRepository.findByEmail("disabled@example.com").orElseThrow();
        user.setStatus(UserStatus.DISABLED);
        userRepository.save(user);

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new LoginRequest("disabled@example.com", DEFAULT_PASSWORD))))
                .andExpect(status().isUnauthorized());
    }
}
