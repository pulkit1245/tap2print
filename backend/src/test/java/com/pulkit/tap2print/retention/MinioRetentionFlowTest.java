package com.pulkit.tap2print.retention;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.auth.dto.RegisterRequest;
import com.pulkit.tap2print.devices.Platform;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.devices.dto.RegisterDeviceRequest;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.ColorMode;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.printing.PrintingJobRepository;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationRequest;
import com.pulkit.tap2print.printing.dto.DownloadAuthorizationResponse;
import com.pulkit.tap2print.printing.dto.PrintOptionsRequest;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCompleteResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadCreatedResponse;
import com.pulkit.tap2print.publicapi.dto.PublicUploadRequest;
import com.pulkit.tap2print.qrsessions.dto.QrSessionCreatedResponse;
import com.pulkit.tap2print.shops.dto.CreateShopRequest;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.mongodb.MongoDBContainer;
import org.testcontainers.utility.DockerImageName;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "app.printing.scheduling-enabled=false",
        "app.storage.bucket=tap2print-flow-test",
        "app.storage.region=us-east-1",
        "app.storage.path-style=true"
})
@AutoConfigureMockMvc
@Import({MinioRetentionFlowTest.MinioConfig.class, TestClockConfig.class})
class MinioRetentionFlowTest {

    private static final String BUCKET = "tap2print-flow-test";
    private static final String ACCESS_KEY = "minioadmin";
    private static final String SECRET_KEY = "minioadmin";

    private static final MongoDBContainer MONGO =
            new MongoDBContainer(DockerImageName.parse("mongo:7")).withReplicaSet();

    private static final GenericContainer<?> MINIO =
            new GenericContainer<>(DockerImageName.parse("alpine/minio:latest-release"))
                    .withEnv("MINIO_ROOT_USER", ACCESS_KEY)
                    .withEnv("MINIO_ROOT_PASSWORD", SECRET_KEY)
                    .withCommand("server", "/data")
                    .withExposedPorts(9000)
                    .withCreateContainerCmdModifier(cmd -> cmd.withUser("root"))
                    .waitingFor(Wait.forHttp("/minio/health/live").forPort(9000)
                            .withStartupTimeout(Duration.ofSeconds(90)));

    static {
        MONGO.start();
        MINIO.start();
    }

    @DynamicPropertySource
    static void mongoProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("tap2print"));
    }

    @BeforeAll
    static void createBucket() {
        try (S3Client client = baseClient()) {
            if (client.listBuckets().buckets().stream()
                    .noneMatch(bucket -> bucket.name().equals(BUCKET))) {
                client.createBucket(builder -> builder.bucket(BUCKET));
            }
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private MongoTemplate mongoTemplate;

    @Autowired
    private Clock clock;

    @Autowired
    private PrintingJobRepository jobRepository;

    @Autowired
    private RetentionService retentionService;

    @Autowired
    private S3Client s3Client;

    @BeforeEach
    void resetState() {
        for (String collection : mongoTemplate.getCollectionNames()) {
            if (!collection.startsWith("system.")) {
                mongoTemplate.remove(new Query(), collection);
            }
        }
        if (clock instanceof MutableClock mutableClock) {
            mutableClock.setInstant(java.time.Instant.now());
        }
    }

    @Test
    void createQrUploadQueueDownloadExpiryRemovesMinioObject() throws Exception {
        AuthResponse owner = register("minioflow@example.com");
        ShopResponse shop = createShop(owner, "MinIO Flow Shop");
        QrSessionCreatedResponse session = createQrSession(owner, shop.id());
        String token = session.url().substring(session.url().lastIndexOf("/s/") + 3);
        byte[] pdf = pdf(2);

        PublicUploadCreatedResponse upload = initiateUpload(token, pdf.length);
        HttpResponse<Void> put = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(URI.create(upload.uploadUrl()))
                        .header("Content-Type", "application/pdf")
                        .PUT(HttpRequest.BodyPublishers.ofByteArray(pdf))
                        .build(),
                HttpResponse.BodyHandlers.discarding());
        assertThat(put.statusCode()).isEqualTo(200);

        PublicUploadCompleteResponse completed = complete(upload.jobId(), upload.uploadToken());
        assertThat(completed.trackingToken()).isNotBlank();
        PrintingJob queued = jobRepository.findById(upload.jobId()).orElseThrow();
        assertThat(queued.getStatus()).isEqualTo(JobStatus.QUEUED);
        assertThat(queued.getDocument().getCloudStatus()).isEqualTo(CloudStatus.UPLOADED);
        String objectKey = queued.getDocument().getObjectKey();

        DeviceResponse device = registerDevice(owner, shop.id());
        HttpResponse<byte[]> download = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(downloadUrl(owner, upload.jobId(), device.id())).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(download.statusCode()).isEqualTo(200);
        assertThat(download.body()).isEqualTo(pdf);

        ((MutableClock) clock).advance(Duration.ofHours(25));
        retentionService.sweep();

        PrintingJob expired = jobRepository.findById(upload.jobId()).orElseThrow();
        assertThat(expired.getStatus()).isEqualTo(JobStatus.EXPIRED);
        assertThat(expired.getDocument().getCloudStatus()).isEqualTo(CloudStatus.DELETED);
        assertThat(expired.getDocument().getDeletedAt()).isNotNull();

        assertThatThrownBy(() -> s3Client.headObject(HeadObjectRequest.builder()
                .bucket(BUCKET)
                .key(objectKey)
                .build()))
                .isInstanceOf(S3Exception.class)
                .satisfies(error -> assertThat(((S3Exception) error).statusCode()).isEqualTo(404));
    }

    private AuthResponse register(String email) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RegisterRequest(email, "password123", "MinIO User",
                                Role.SHOPKEEPER))))
                .andExpect(status().isCreated())
                .andReturn();
        return read(result, AuthResponse.class);
    }

    private ShopResponse createShop(AuthResponse owner, String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops")
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new CreateShopRequest(name, "Addr", "999", null))))
                .andExpect(status().isCreated())
                .andReturn();
        return read(result, ShopResponse.class);
    }

    private QrSessionCreatedResponse createQrSession(AuthResponse owner, String shopId)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops/{id}/qr-sessions", shopId)
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isCreated())
                .andReturn();
        return read(result, QrSessionCreatedResponse.class);
    }

    private PublicUploadCreatedResponse initiateUpload(String token, long sizeBytes)
            throws Exception {
        PublicUploadRequest request = new PublicUploadRequest("flow.pdf", "application/pdf",
                sizeBytes, new PrintOptionsRequest(1, ColorMode.BW, "A4", false, null),
                null, null);
        MvcResult result = mockMvc.perform(post("/api/v1/public/qr/{token}/uploads", token)
                        .header("Idempotency-Key", "minio-flow-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(request)))
                .andExpect(status().isCreated())
                .andReturn();
        return read(result, PublicUploadCreatedResponse.class);
    }

    private PublicUploadCompleteResponse complete(String jobId, String uploadToken)
            throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/public/uploads/{jobId}/complete", jobId)
                                .header("X-Upload-Token", uploadToken))
                .andExpect(status().isOk())
                .andReturn();
        return read(result, PublicUploadCompleteResponse.class);
    }

    private DeviceResponse registerDevice(AuthResponse owner, String shopId) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/shops/{id}/devices", shopId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new RegisterDeviceRequest(Platform.WINDOWS, "MinIO Device",
                                null))))
                .andExpect(status().isCreated())
                .andReturn();
        return read(result, DeviceResponse.class);
    }

    private URI downloadUrl(AuthResponse owner, String jobId, String deviceId) throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/printing-jobs/{id}/download-authorization", jobId)
                                .header("Authorization", bearer(owner))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(new DownloadAuthorizationRequest(deviceId))))
                .andExpect(status().isOk())
                .andReturn();
        DownloadAuthorizationResponse response = read(result,
                DownloadAuthorizationResponse.class);
        return URI.create(response.url());
    }

    private byte[] pdf(int pages) throws Exception {
        try (PDDocument document = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                document.addPage(new PDPage());
            }
            document.save(out);
            return out.toByteArray();
        }
    }

    private String bearer(AuthResponse response) {
        return "Bearer " + response.accessToken();
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private <T> T read(MvcResult result, Class<T> type) throws Exception {
        return objectMapper.readValue(result.getResponse().getContentAsString(), type);
    }

    private static S3Client baseClient() {
        return S3Client.builder()
                .endpointOverride(endpoint())
                .region(Region.US_EAST_1)
                .credentialsProvider(credentials())
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(true)
                        .build())
                .build();
    }

    private static S3Presigner basePresigner() {
        return S3Presigner.builder()
                .endpointOverride(endpoint())
                .region(Region.US_EAST_1)
                .credentialsProvider(credentials())
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(true)
                        .build())
                .build();
    }

    private static URI endpoint() {
        return URI.create("http://" + MINIO.getHost() + ":" + MINIO.getMappedPort(9000));
    }

    private static StaticCredentialsProvider credentials() {
        return StaticCredentialsProvider.create(AwsBasicCredentials.create(ACCESS_KEY, SECRET_KEY));
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class MinioConfig {

        @Bean(destroyMethod = "close")
        @Primary
        S3Client minioS3Client() {
            return baseClient();
        }

        @Bean(destroyMethod = "close")
        @Primary
        S3Presigner minioS3Presigner() {
            return basePresigner();
        }
    }
}
