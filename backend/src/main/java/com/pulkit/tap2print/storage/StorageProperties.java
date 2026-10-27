package com.pulkit.tap2print.storage;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Getter
@Setter
@ConfigurationProperties(prefix = "app.storage")
public class StorageProperties {

    private String bucket = "tap2print";

    private String region = "us-east-1";

    private String endpoint;

    private boolean pathStyle = false;
}
