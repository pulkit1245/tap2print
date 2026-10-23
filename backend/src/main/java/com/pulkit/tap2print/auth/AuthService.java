package com.pulkit.tap2print.auth;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.auth.dto.LoginRequest;
import com.pulkit.tap2print.auth.dto.RegisterRequest;
import com.pulkit.tap2print.auth.dto.UserSummary;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.UnauthorizedException;
import com.pulkit.tap2print.users.User;
import com.pulkit.tap2print.users.UserRepository;
import com.pulkit.tap2print.users.UserStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final Clock clock;

    public AuthResponse register(RegisterRequest req) {
        String email = req.email().trim().toLowerCase();

        if (userRepository.existsByEmail(email)) {
            throw new ConflictException("Email already registered");
        }

        User user = User.builder()
                .email(email)
                .passwordHash(passwordEncoder.encode(req.password()))
                .displayName(req.displayName().trim())
                .role(req.role())
                .status(UserStatus.ACTIVE)
                .createdAt(Instant.now(clock))
                .build();

        try {
            user = userRepository.save(user);
        } catch (DuplicateKeyException e) {
            throw new ConflictException("Email already registered");
        }
        return toResponse(user, refreshTokenService.issue(user.getId(), null).value());
    }

    public AuthResponse login(LoginRequest req) {
        String email = req.email().trim().toLowerCase();

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UnauthorizedException("Invalid email or password"));

        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())
                || user.getStatus() != UserStatus.ACTIVE) {
            throw new UnauthorizedException("Invalid email or password");
        }
        return toResponse(user, refreshTokenService.issue(user.getId(), null).value());
    }

    public AuthResponse refresh(String rawRefreshToken) {
        RefreshTokenService.RotationResult rotated = refreshTokenService.rotate(rawRefreshToken);
        return toResponse(rotated.user(), rotated.token().value());
    }

    public void logout(String rawRefreshToken) {
        refreshTokenService.revoke(rawRefreshToken);
    }

    private AuthResponse toResponse(User user, String refreshToken) {
        return new AuthResponse(
                jwtService.generateAccessToken(user),
                refreshToken,
                "Bearer",
                jwtService.getAccessTokenSeconds(),
                new UserSummary(user.getId(), user.getEmail(), user.getDisplayName(), user.getRole()));
    }
}
