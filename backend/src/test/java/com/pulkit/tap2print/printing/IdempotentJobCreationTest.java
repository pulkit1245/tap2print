package com.pulkit.tap2print.printing;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.printing.dto.WalkInJobCreatedResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.query.Query;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestClockConfig.class)
class IdempotentJobCreationTest extends PrintingTestBase {

    @Test
    void sameKeyReturnsTheOriginalJobAndShowsPickupCodeOnlyOnce() throws Exception {
        AuthResponse owner = registerUser("idemowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Idempotent Shop");

        WalkInJobCreatedResponse first = createDefaultJob(owner, shop.id(), "walk-in-key-1");
        WalkInJobCreatedResponse second = createDefaultJob(owner, shop.id(), "walk-in-key-1");

        assertThat(first.job().id()).isEqualTo(second.job().id());
        assertThat(first.pickupCode()).matches("\\d{6}");
        assertThat(second.pickupCode()).isNull();
        assertThat(mongoTemplate.count(new Query(), PrintingJob.class)).isEqualTo(1);

        WalkInJobCreatedResponse other = createDefaultJob(owner, shop.id(), "walk-in-key-2");
        assertThat(other.job().id()).isNotEqualTo(first.job().id());
        assertThat(mongoTemplate.count(new Query(), PrintingJob.class)).isEqualTo(2);
    }
}
