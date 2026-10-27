package com.pulkit.tap2print.storage;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import java.io.InputStream;
import java.net.URI;
import java.time.Duration;

@Service
@RequiredArgsConstructor
public class S3StorageService implements StorageService {

    private static final Duration MAX_UPLOAD_TTL = Duration.ofMinutes(5);
    private static final Duration MAX_DOWNLOAD_TTL = Duration.ofMinutes(2);

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;
    private final StorageProperties properties;

    @Override
    public URI createUploadUrl(String key, String contentType, Duration ttl) {
        Duration effective = capped(ttl, MAX_UPLOAD_TTL);
        var request = s3Presigner.presignPutObject(presign -> presign
                .signatureDuration(effective)
                .putObjectRequest(put -> put
                        .bucket(properties.getBucket())
                        .key(key)
                        .contentType(contentType)));
        return toUri(request.url());
    }

    @Override
    public URI createDownloadUrl(String key, Duration ttl) {
        Duration effective = capped(ttl, MAX_DOWNLOAD_TTL);
        var request = s3Presigner.presignGetObject(presign -> presign
                .signatureDuration(effective)
                .getObjectRequest(get -> get
                        .bucket(properties.getBucket())
                        .key(key)));
        return toUri(request.url());
    }

    @Override
    public StoredObject head(String key) {
        HeadObjectResponse response = s3Client.headObject(HeadObjectRequest.builder()
                .bucket(properties.getBucket())
                .key(key)
                .build());
        return new StoredObject(response.contentLength(), response.contentType());
    }

    @Override
    public void put(String key, byte[] bytes, String contentType) {
        s3Client.putObject(PutObjectRequest.builder()
                .bucket(properties.getBucket())
                .key(key)
                .contentType(contentType)
                .build(), RequestBody.fromBytes(bytes));
    }

    @Override
    public InputStream openRange(String key, long from, long to) {
        return s3Client.getObject(GetObjectRequest.builder()
                .bucket(properties.getBucket())
                .key(key)
                .range("bytes=" + from + "-" + to)
                .build());
    }

    @Override
    public InputStream openStream(String key) {
        return s3Client.getObject(GetObjectRequest.builder()
                .bucket(properties.getBucket())
                .key(key)
                .build());
    }

    @Override
    public void delete(String key) {
        s3Client.deleteObject(DeleteObjectRequest.builder()
                .bucket(properties.getBucket())
                .key(key)
                .build());
    }

    private URI toUri(java.net.URL url) {
        try {
            return url.toURI();
        } catch (java.net.URISyntaxException e) {
            throw new IllegalStateException("Presigned URL is not a valid URI", e);
        }
    }

    private Duration capped(Duration requested, Duration maximum) {
        if (requested == null || requested.isNegative() || requested.isZero()) {
            return maximum;
        }
        return requested.compareTo(maximum) > 0 ? maximum : requested;
    }
}
