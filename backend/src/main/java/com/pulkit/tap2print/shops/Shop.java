package com.pulkit.tap2print.shops;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Document(collection = "shops")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Shop {

    @Id
    private String id;

    private String name;

    private String address;

    private String phone;

    private String timezone;

    private ShopSettings settings;

    @Builder.Default
    private List<ShopMember> members = new ArrayList<>();

    private SubscriptionStatus subscriptionStatus;

    private Instant createdAt;

    private Instant updatedAt;

    @Version
    private Long version;
}
