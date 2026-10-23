package com.pulkit.tap2print.shops;

import com.pulkit.tap2print.common.ForbiddenException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.Objects;

@Service
@RequiredArgsConstructor
public class ShopAccessService {

    private final ShopRepository shopRepository;

    /**
     * Returns the shop when the user is an active member. Deliberately throws the same
     * ForbiddenException for a missing shop and for a non-member, so callers cannot probe which
     * shops exist.
     */
    public Shop requireMember(String shopId, String userId) {
        Shop shop = shopRepository.findById(shopId)
                .orElseThrow(() -> new ForbiddenException("Access denied"));
        boolean activeMember = shop.getMembers() != null && shop.getMembers().stream()
                .anyMatch(member -> Objects.equals(member.getUserId(), userId)
                        && member.getStatus() == MemberStatus.ACTIVE);
        if (!activeMember) {
            throw new ForbiddenException("Access denied");
        }
        return shop;
    }

    public Shop requireOwner(String shopId, String userId) {
        Shop shop = shopRepository.findById(shopId)
                .orElseThrow(() -> new ForbiddenException("Access denied"));
        boolean activeOwner = shop.getMembers() != null && shop.getMembers().stream()
                .anyMatch(member -> Objects.equals(member.getUserId(), userId)
                        && member.getStatus() == MemberStatus.ACTIVE
                        && member.getRole() == ShopMemberRole.OWNER);
        if (!activeOwner) {
            throw new ForbiddenException("Access denied");
        }
        return shop;
    }
}
