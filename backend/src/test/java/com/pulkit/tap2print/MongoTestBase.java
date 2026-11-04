package com.pulkit.tap2print;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.auth.dto.RegisterRequest;
import com.pulkit.tap2print.storage.InMemoryStorageConfig;
import com.pulkit.tap2print.support.MutableClock;
import com.pulkit.tap2print.users.Role;
import com.pulkit.tap2print.users.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.mongodb.MongoDBContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "app.printing.scheduling-enabled=false")
@AutoConfigureMockMvc
@Import(InMemoryStorageConfig.class)
public abstract class MongoTestBase {

    protected static final String DEFAULT_PASSWORD = "password123";

    private static final MongoDBContainer MONGO =
            new MongoDBContainer(DockerImageName.parse("mongo:7")).withReplicaSet();

    static {
        MONGO.start();
    }

    @DynamicPropertySource
    static void mongoProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("tap2print"));
    }

    @Autowired
    protected MockMvc mockMvc;

    @Autowired
    protected ObjectMapper objectMapper;

    @Autowired
    protected MongoTemplate mongoTemplate;

    @Autowired
    protected UserRepository userRepository;

    @Autowired
    protected Clock clock;

    @BeforeEach
    void resetBaseState() {
        for (String collection : mongoTemplate.getCollectionNames()) {
            if (!collection.startsWith("system.")) {
                mongoTemplate.remove(new Query(), collection);
            }
        }
        if (clock instanceof MutableClock mutableClock) {
            mutableClock.setInstant(Instant.now());
        }
    }

    protected AuthResponse registerUser(String email, Role role) throws Exception {
        return registerUser(email, DEFAULT_PASSWORD, role);
    }

    protected AuthResponse registerUser(String email, String password, Role role) throws Exception {
        RegisterRequest request = new RegisterRequest(email, password, "Test User", role);
        String body = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return objectMapper.readValue(body, AuthResponse.class);
    }

    protected String bearer(AuthResponse response) {
        return "Bearer " + response.accessToken();
    }

    protected String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }
}
