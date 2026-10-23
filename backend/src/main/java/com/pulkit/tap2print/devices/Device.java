package com.pulkit.tap2print.devices;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "devices")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Device {

    @Id
    private String id;

    @Indexed
    private String shopId;

    private String userId;

    private Platform platform;

    private String name;

    private String pushToken;

    private Instant lastSeenAt;

    private Instant createdAt;

    private Instant revokedAt;
}
