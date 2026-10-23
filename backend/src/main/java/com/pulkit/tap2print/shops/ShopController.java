package com.pulkit.tap2print.shops;

import com.pulkit.tap2print.auth.AuthPrincipal;
import com.pulkit.tap2print.common.PageResponse;
import com.pulkit.tap2print.shops.dto.AddMemberRequest;
import com.pulkit.tap2print.shops.dto.CreateShopRequest;
import com.pulkit.tap2print.shops.dto.ShopMemberResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.shops.dto.ShopSettingsResponse;
import com.pulkit.tap2print.shops.dto.UpdateShopSettingsRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/shops")
@RequiredArgsConstructor
public class ShopController {

    private final ShopService shopService;

    @PostMapping
    public ResponseEntity<ShopResponse> create(@AuthenticationPrincipal AuthPrincipal principal,
                                               @Valid @RequestBody CreateShopRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(shopService.create(principal, req));
    }

    @GetMapping("/mine")
    public PageResponse<ShopResponse> mine(@AuthenticationPrincipal AuthPrincipal principal,
                                           @RequestParam(defaultValue = "0") int page,
                                           @RequestParam(defaultValue = "20") int size) {
        return shopService.mine(principal, page, size);
    }

    @GetMapping("/{id}")
    public ShopResponse get(@AuthenticationPrincipal AuthPrincipal principal,
                            @PathVariable String id) {
        return shopService.get(id, principal);
    }

    @PatchMapping("/{id}/settings")
    public ShopSettingsResponse updateSettings(@AuthenticationPrincipal AuthPrincipal principal,
                                               @PathVariable String id,
                                               @Valid @RequestBody UpdateShopSettingsRequest req) {
        return shopService.updateSettings(id, principal, req);
    }

    @PostMapping("/{id}/members")
    public ResponseEntity<ShopMemberResponse> addMember(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @PathVariable String id,
                                                        @Valid @RequestBody AddMemberRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(shopService.addMember(id, principal, req));
    }

    @DeleteMapping("/{id}/members/{userId}")
    public ResponseEntity<Void> removeMember(@AuthenticationPrincipal AuthPrincipal principal,
                                             @PathVariable String id,
                                             @PathVariable String userId) {
        shopService.removeMember(id, principal, userId);
        return ResponseEntity.noContent().build();
    }
}
