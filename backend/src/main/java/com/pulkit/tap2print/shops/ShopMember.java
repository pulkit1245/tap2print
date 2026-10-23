package com.pulkit.tap2print.shops;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.mongodb.core.index.Indexed;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ShopMember {

    @Indexed
    private String userId;

    private ShopMemberRole role;

    private MemberStatus status;

    private Instant addedAt;
}
