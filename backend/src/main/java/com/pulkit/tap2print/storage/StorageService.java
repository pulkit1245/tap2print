package com.pulkit.tap2print.storage;

import java.io.InputStream;
import java.net.URI;
import java.time.Duration;

public interface StorageService {

    URI createUploadUrl(String key, String contentType, Duration ttl);

    URI createDownloadUrl(String key, Duration ttl);

    StoredObject head(String key);

    void put(String key, byte[] bytes, String contentType);

    InputStream openRange(String key, long from, long to);

    InputStream openStream(String key);

    void delete(String key);
}
