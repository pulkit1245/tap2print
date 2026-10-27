package com.pulkit.tap2print.events;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "shop_events")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ShopEvent {

    @Id
    private String id;

    private String shopId;

    private long seq;

    private ShopEventType type;

    private String jobId;

    private Instant createdAt;
}
