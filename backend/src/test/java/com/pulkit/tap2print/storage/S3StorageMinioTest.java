package com.pulkit.tap2print.storage;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Testcontainers
class S3StorageMinioTest {

    private static final String BUCKET = "tap2print-test";
    private static final String ACCESS_KEY = "minioadmin";
    private static final String SECRET_KEY = "minioadmin";

    @Container
    static final GenericContainer<?> MINIO =
            new GenericContainer<>(DockerImageName.parse("alpine/minio:latest-release"))
                    .withEnv("MINIO_ROOT_USER", ACCESS_KEY)
                    .withEnv("MINIO_ROOT_PASSWORD", SECRET_KEY)
                    .withCommand("server", "/data")
                    .withExposedPorts(9000)
                    .withCreateContainerCmdModifier(cmd -> cmd.withUser("root"))
                    .waitingFor(org.testcontainers.containers.wait.strategy.Wait
                            .forHttp("/minio/health/live")
                            .forPort(9000)
                            .withStartupTimeout(Duration.ofSeconds(90)));

    private static S3Client client;
    private static S3StorageService storage;

    @BeforeAll
    static void setUp() {
        URI endpoint = URI.create("http://" + MINIO.getHost() + ":" + MINIO.getMappedPort(9000));
        StaticCredentialsProvider credentials = StaticCredentialsProvider.create(
                AwsBasicCredentials.create(ACCESS_KEY, SECRET_KEY));
        S3Configuration serviceConfig = S3Configuration.builder()
                .pathStyleAccessEnabled(true)
                .build();

        client = S3Client.builder()
                .endpointOverride(endpoint)
                .region(Region.US_EAST_1)
                .credentialsProvider(credentials)
                .serviceConfiguration(serviceConfig)
                .build();
        S3Presigner presigner = S3Presigner.builder()
                .endpointOverride(endpoint)
                .region(Region.US_EAST_1)
                .credentialsProvider(credentials)
                .serviceConfiguration(serviceConfig)
                .build();

        client.createBucket(builder -> builder.bucket(BUCKET));

        StorageProperties properties = new StorageProperties();
        properties.setBucket(BUCKET);
        properties.setRegion("us-east-1");
        properties.setEndpoint(endpoint.toString());
        properties.setPathStyle(true);
        storage = new S3StorageService(client, presigner, properties);
    }

    @AfterAll
    static void tearDown() {
        if (client != null) {
            client.close();
        }
    }

    @Test
    void presignedUploadHeadStreamRangeDownloadAndDelete() throws Exception {
        String key = "shops/shop-1/jobs/job-1/" + java.util.UUID.randomUUID() + ".bin";
        byte[] bytes = "%PDF-1.4 minio storage test".getBytes();

        URI uploadUrl = storage.createUploadUrl(key, "application/pdf", Duration.ofMinutes(5));
        HttpResponse<Void> put = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(uploadUrl)
                        .header("Content-Type", "application/pdf")
                        .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes))
                        .build(),
                HttpResponse.BodyHandlers.discarding());
        assertThat(put.statusCode()).isEqualTo(200);

        StoredObject head = storage.head(key);
        assertThat(head.sizeBytes()).isEqualTo(bytes.length);

        try (InputStream input = storage.openStream(key)) {
            assertThat(input.readAllBytes()).isEqualTo(bytes);
        }
        try (InputStream range = storage.openRange(key, 0, 4)) {
            assertThat(new String(range.readAllBytes())).isEqualTo("%PDF-");
        }

        URI downloadUrl = storage.createDownloadUrl(key, Duration.ofMinutes(2));
        HttpResponse<byte[]> get = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(downloadUrl).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(get.statusCode()).isEqualTo(200);
        assertThat(get.body()).isEqualTo(bytes);

        storage.delete(key);
        assertThatThrownBy(() -> storage.head(key)).isInstanceOf(RuntimeException.class);
    }
}
