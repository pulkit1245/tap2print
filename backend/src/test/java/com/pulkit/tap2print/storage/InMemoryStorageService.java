package com.pulkit.tap2print.storage;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.Arrays;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

public class InMemoryStorageService implements StorageService {

    private final Map<String, Entry> objects = new ConcurrentHashMap<>();
    private final AtomicInteger deleteCount = new AtomicInteger();
    private final AtomicInteger deleteFailuresRemaining = new AtomicInteger();

    @Override
    public URI createUploadUrl(String key, String contentType, Duration ttl) {
        return URI.create("memory://upload/" + key);
    }

    @Override
    public URI createDownloadUrl(String key, Duration ttl) {
        return URI.create("memory://download/" + key);
    }

    @Override
    public StoredObject head(String key) {
        Entry entry = require(key);
        return new StoredObject(entry.bytes().length, entry.contentType());
    }

    @Override
    public void put(String key, byte[] bytes, String contentType) {
        objects.put(key, new Entry(bytes.clone(), contentType));
    }

    @Override
    public InputStream openRange(String key, long from, long to) {
        Entry entry = require(key);
        int start = (int) Math.max(0, Math.min(from, entry.bytes().length));
        int end = (int) Math.max(start, Math.min(to + 1, entry.bytes().length));
        return new ByteArrayInputStream(Arrays.copyOfRange(entry.bytes(), start, end));
    }

    @Override
    public InputStream openStream(String key) {
        return new ByteArrayInputStream(require(key).bytes());
    }

    @Override
    public void delete(String key) {
        if (deleteFailuresRemaining.getAndUpdate(value -> value > 0 ? value - 1 : 0) > 0) {
            throw new IllegalStateException("Simulated object deletion failure");
        }
        objects.remove(key);
        deleteCount.incrementAndGet();
    }

    public void failNextDeletes(int count) {
        deleteFailuresRemaining.set(Math.max(count, 0));
    }

    public int deleteCount() {
        return deleteCount.get();
    }

    public void resetDeleteTracking() {
        deleteCount.set(0);
        deleteFailuresRemaining.set(0);
    }

    public void putFromUploadUrl(String uploadUrl, byte[] bytes) {
        putFromUploadUrl(uploadUrl, "application/pdf", bytes);
    }

    public void putFromUploadUrl(String uploadUrl, String contentType, byte[] bytes) {
        put(keyFromUploadUrl(uploadUrl), bytes, contentType);
    }

    public boolean contains(String key) {
        return objects.containsKey(key);
    }

    public byte[] bytes(String key) {
        return require(key).bytes().clone();
    }

    public String keyFromUploadUrl(String uploadUrl) {
        String prefix = "memory://upload/";
        if (!uploadUrl.startsWith(prefix)) {
            throw new IllegalArgumentException("Not an in-memory upload URL");
        }
        return uploadUrl.substring(prefix.length());
    }

    public void clear() {
        objects.clear();
    }

    private Entry require(String key) {
        Entry entry = objects.get(key);
        if (entry == null) {
            throw new NoSuchElementException("Object not found: " + key);
        }
        return entry;
    }

    private record Entry(byte[] bytes, String contentType) {
    }
}
