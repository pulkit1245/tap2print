package com.pulkit.tap2print.shops;

import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.common.BadRequestException;
import com.pulkit.tap2print.common.ConflictException;
import com.pulkit.tap2print.common.ForbiddenException;
import com.pulkit.tap2print.common.NotFoundException;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.shops.dto.AddMemberRequest;
import com.pulkit.tap2print.shops.dto.CreateShopRequest;
import com.pulkit.tap2print.shops.dto.ShopMemberResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.shops.dto.ShopSettingsResponse;
import com.pulkit.tap2print.shops.dto.UpdateShopSettingsRequest;
import com.pulkit.tap2print.users.Role;
import com.pulkit.tap2print.users.User;
import com.pulkit.tap2print.users.UserRepository;
import com.pulkit.tap2print.users.UserStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.DateTimeException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class ShopService {

    private static final String DEFAULT_TIMEZONE = "Asia/Kolkata";

    private final ShopRepository shopRepository;
    private final UserRepository userRepository;
    private final ShopAccessService shopAccessService;
    private final Clock clock;

    public ShopResponse create(AuthPrincipal principal, CreateShopRequest req) {
        User user = userRepository.findById(principal.userId())
                .orElseThrow(() -> new ForbiddenException("Access denied"));
        if (user.getRole() != Role.SHOPKEEPER || user.getStatus() != UserStatus.ACTIVE) {
            throw new ForbiddenException("Only shopkeepers can create shops");
        }

        Instant now = Instant.now(clock);
        Shop shop = Shop.builder()
                .name(req.name().trim())
                .address(trimToNull(req.address()))
                .phone(trimToNull(req.phone()))
                .timezone(resolveTimezone(req.timezone()))
                .settings(ShopSettings.builder().build())
                .members(new ArrayList<>(List.of(ShopMember.builder()
                        .userId(user.getId())
                        .role(ShopMemberRole.OWNER)
                        .status(MemberStatus.ACTIVE)
                        .addedAt(now)
                        .build())))
                .subscriptionStatus(SubscriptionStatus.TRIAL)
                .createdAt(now)
                .updatedAt(now)
                .build();
        return toResponse(shopRepository.save(shop));
    }

    public PageResponse<ShopResponse> mine(AuthPrincipal principal, int page, int size) {
        Page<Shop> shops = shopRepository.findActiveByMember(principal.userId(),
                pageRequest(page, size));
        return PageResponse.of(shops, this::toResponse);
    }

    public ShopResponse get(String shopId, AuthPrincipal principal) {
        return toResponse(shopAccessService.requireMember(shopId, principal.userId()));
    }

    public ShopSettingsResponse updateSettings(String shopId, AuthPrincipal principal,
                                               UpdateShopSettingsRequest req) {
        Shop shop = shopAccessService.requireOwner(shopId, principal.userId());
        ShopSettings settings = shop.getSettings();

        if (req.supportedPaperSizes() != null) {
            List<String> sizes = req.supportedPaperSizes().stream()
                    .map(String::trim)
                    .filter(size -> !size.isEmpty())
                    .toList();
            if (sizes.isEmpty()) {
                throw new BadRequestException("supportedPaperSizes must not be empty");
            }
            settings.setSupportedPaperSizes(new ArrayList<>(sizes));
        }
        if (req.pricePerPageBwMinor() != null) {
            settings.setPricePerPageBwMinor(req.pricePerPageBwMinor());
        }
        if (req.pricePerPageColorMinor() != null) {
            settings.setPricePerPageColorMinor(req.pricePerPageColorMinor());
        }
        if (req.duplexDiscountPercent() != null) {
            settings.setDuplexDiscountPercent(req.duplexDiscountPercent());
        }
        if (req.maxFileSizeMb() != null) {
            settings.setMaxFileSizeMb(req.maxFileSizeMb());
        }
        if (req.maxPagesPerJob() != null) {
            settings.setMaxPagesPerJob(req.maxPagesPerJob());
        }
        if (req.upiId() != null) {
            String upiId = trimToNull(req.upiId());
            if (upiId != null && !isValidVpa(upiId)) {
                throw new BadRequestException("upiId must be a valid UPI VPA");
            }
            settings.setUpiId(upiId);
        }
        if (req.upiPayeeName() != null) {
            settings.setUpiPayeeName(trimToNull(req.upiPayeeName()));
        }
        if (req.acceptsCash() != null) {
            settings.setAcceptsCash(req.acceptsCash());
        }
        if (req.acceptsUpi() != null) {
            settings.setAcceptsUpi(req.acceptsUpi());
        }
        if (req.deleteLocalAfterPrint() != null) {
            settings.setDeleteLocalAfterPrint(req.deleteLocalAfterPrint());
        }

        shop.setUpdatedAt(Instant.now(clock));
        Shop saved = shopRepository.save(shop);
        return toSettingsResponse(saved.getSettings());
    }

    public ShopMemberResponse addMember(String shopId, AuthPrincipal principal, AddMemberRequest req) {
        Shop shop = shopAccessService.requireOwner(shopId, principal.userId());
        String email = req.email().trim().toLowerCase();

        User target = userRepository.findByEmail(email)
                .orElseThrow(() -> new NotFoundException("User not found"));
        if (target.getRole() != Role.SHOPKEEPER) {
            throw new BadRequestException("User is not a shopkeeper");
        }
        if (target.getStatus() != UserStatus.ACTIVE) {
            throw new BadRequestException("User is not active");
        }

        Instant now = Instant.now(clock);
        ShopMember existing = shop.getMembers().stream()
                .filter(member -> Objects.equals(member.getUserId(), target.getId()))
                .findFirst()
                .orElse(null);

        ShopMember member;
        if (existing != null) {
            if (existing.getStatus() == MemberStatus.ACTIVE) {
                throw new ConflictException("User is already a member");
            }
            existing.setStatus(MemberStatus.ACTIVE);
            existing.setRole(ShopMemberRole.STAFF);
            existing.setAddedAt(now);
            member = existing;
        } else {
            member = ShopMember.builder()
                    .userId(target.getId())
                    .role(ShopMemberRole.STAFF)
                    .status(MemberStatus.ACTIVE)
                    .addedAt(now)
                    .build();
            shop.getMembers().add(member);
        }

        shop.setUpdatedAt(now);
        shopRepository.save(shop);
        return toMemberResponse(member);
    }

    public void removeMember(String shopId, AuthPrincipal principal, String targetUserId) {
        Shop shop = shopAccessService.requireOwner(shopId, principal.userId());

        ShopMember member = shop.getMembers().stream()
                .filter(m -> Objects.equals(m.getUserId(), targetUserId)
                        && m.getStatus() == MemberStatus.ACTIVE)
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Member not found"));

        if (member.getRole() == ShopMemberRole.OWNER) {
            long activeOwners = shop.getMembers().stream()
                    .filter(m -> m.getStatus() == MemberStatus.ACTIVE
                            && m.getRole() == ShopMemberRole.OWNER)
                    .count();
            if (activeOwners <= 1) {
                throw new BadRequestException("Cannot remove the last owner");
            }
        }

        member.setStatus(MemberStatus.REMOVED);
        shop.setUpdatedAt(Instant.now(clock));
        shopRepository.save(shop);
    }

    private PageRequest pageRequest(int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        return PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));
    }

    private String resolveTimezone(String timezone) {
        if (timezone == null || timezone.isBlank()) {
            return DEFAULT_TIMEZONE;
        }
        try {
            return ZoneId.of(timezone).getId();
        } catch (DateTimeException e) {
            throw new BadRequestException("Invalid timezone");
        }
    }

    public static boolean isValidVpa(String value) {
        if (value == null) {
            return false;
        }
        return value.matches("^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$");
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private ShopResponse toResponse(Shop shop) {
        return new ShopResponse(
                shop.getId(),
                shop.getName(),
                shop.getAddress(),
                shop.getPhone(),
                shop.getTimezone(),
                toSettingsResponse(shop.getSettings()),
                shop.getMembers().stream().map(this::toMemberResponse).toList(),
                shop.getSubscriptionStatus(),
                shop.getCreatedAt(),
                shop.getUpdatedAt());
    }

    private ShopMemberResponse toMemberResponse(ShopMember member) {
        return new ShopMemberResponse(member.getUserId(), member.getRole(), member.getStatus(),
                member.getAddedAt());
    }

    private ShopSettingsResponse toSettingsResponse(ShopSettings settings) {
        return new ShopSettingsResponse(
                settings.getSupportedPaperSizes(),
                settings.getPricePerPageBwMinor(),
                settings.getPricePerPageColorMinor(),
                settings.getDuplexDiscountPercent(),
                settings.getMaxFileSizeMb(),
                settings.getMaxPagesPerJob(),
                settings.getUpiId(),
                settings.isDeleteLocalAfterPrint(),
                settings.getUpiPayeeName(),
                settings.isAcceptsCash(),
                settings.isAcceptsUpi());
    }
}
