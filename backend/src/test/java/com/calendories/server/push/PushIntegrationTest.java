package com.calendories.server.push;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.auth.JwtService;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PushIntegrationTest {

    private static final TestVapidKeys KEYS = TestVapidKeys.generate();
    private static final String AUTH = TestVapidKeys.encode(new byte[16]);

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository users;

    @Autowired
    private PushSubscriptionRepository subscriptions;

    @Autowired
    private TransactionTemplate transactions;

    @DynamicPropertySource
    static void vapid(DynamicPropertyRegistry registry) {
        registry.add("push.vapid.public-key", KEYS::publicKey);
        registry.add("push.vapid.private-key", KEYS::privateKey);
        registry.add("push.vapid.subject", () -> TestVapidKeys.SUBJECT);
    }

    @AfterEach
    void clear() {
        subscriptions.deleteAll();
    }

    @Test
    void sharesThePublicKeyWithSignedInUsersOnly() throws Exception {
        mockMvc.perform(get("/api/push/key").header(HttpHeaders.AUTHORIZATION, bearer(saveUser())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.public_key").value(KEYS.publicKey()));
        mockMvc.perform(get("/api/push/key")).andExpect(status().is4xxClientError());
    }

    @Test
    void movesADeviceToTheUserWhoSignedInLast() throws Exception {
        User first = saveUser();
        User second = saveUser();

        subscribe(first, "https://push.example.com/1", KEYS.publicKey(), AUTH).andExpect(status().isNoContent());
        subscribe(second, "https://push.example.com/1", KEYS.publicKey(), AUTH).andExpect(status().isNoContent());

        assertThat(subscriptions.findByUserId(first.getId())).isEmpty();
        assertThat(subscriptions.findByUserId(second.getId())).hasSize(1);
    }

    @Test
    void keepsOnlyTheLatestDevices() throws Exception {
        User user = saveUser();
        for (int device = 0; device <= PushSubscriptions.MAX_PER_USER; device++) {
            subscribe(user, "https://push.example.com/" + device, KEYS.publicKey(), AUTH);
        }

        assertThat(subscriptions.findByUserId(user.getId())).hasSize(PushSubscriptions.MAX_PER_USER)
                .extracting(PushSubscription::getEndpoint).doesNotContain("https://push.example.com/0");
    }

    @Test
    void keepsTheDeviceLimitWhenDevicesSubscribeAtTheSameTime() throws Exception {
        User user = saveUser();
        for (int device = 1; device < PushSubscriptions.MAX_PER_USER; device++) {
            subscribe(user, "https://push.example.com/" + device, KEYS.publicKey(), AUTH);
        }

        try (ExecutorService executor = Executors.newSingleThreadExecutor()) {
            Future<ResultActions> second = transactions.execute(status -> {
                try {
                    subscribe(user, "https://push.example.com/first", KEYS.publicKey(), AUTH);
                    Future<ResultActions> response = executor.submit(
                            () -> subscribe(user, "https://push.example.com/second", KEYS.publicKey(), AUTH));
                    assertThatThrownBy(() -> response.get(1, TimeUnit.SECONDS)).isInstanceOf(TimeoutException.class);
                    return response;
                } catch (Exception exception) {
                    throw new IllegalStateException(exception);
                }
            });
            second.get(10, TimeUnit.SECONDS).andExpect(status().isNoContent());
        }

        assertThat(subscriptions.findByUserId(user.getId())).hasSize(PushSubscriptions.MAX_PER_USER);
    }

    @Test
    void forgetsADevice() throws Exception {
        User user = saveUser();
        subscribe(user, "https://push.example.com/1", KEYS.publicKey(), AUTH);

        subscriptions.remove(subscriptions.findByUserId(user.getId()).getFirst().getId());

        assertThat(subscriptions.findByUserId(user.getId())).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://push.example.com/1", "https://user@push.example.com/1", "https:///1", "not a link"})
    void rejectsAddressesThatAreNotPushServices(String endpoint) throws Exception {
        subscribe(saveUser(), endpoint, KEYS.publicKey(), AUTH).andExpect(status().isBadRequest());
    }

    @Test
    void rejectsIncorrectKeys() throws Exception {
        User user = saveUser();

        subscribe(user, "https://push.example.com/1", "short", AUTH).andExpect(status().isBadRequest());
        subscribe(user, "https://push.example.com/1", KEYS.publicKey(), "short").andExpect(status().isBadRequest());
        send(user, "{\"endpoint\": \"https://push.example.com/1\"}").andExpect(status().isBadRequest());
        assertThat(subscriptions.findByUserId(user.getId())).isEmpty();
    }

    private ResultActions subscribe(User user, String endpoint, String key, String auth) throws Exception {
        return send(user, "{\"endpoint\": \"%s\", \"keys\": {\"p256dh\": \"%s\", \"auth\": \"%s\"}}"
                .formatted(endpoint, key, auth));
    }

    private ResultActions send(User user, String body) throws Exception {
        return mockMvc.perform(put("/api/push/subscription").header(HttpHeaders.AUTHORIZATION, bearer(user))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private String bearer(User user) {
        return "Bearer " + jwtService.generateToken(user.getId(), user.getEmail());
    }

    private User saveUser() {
        User user = new User();
        user.setEmail("push-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(UserRole.USER);
        return users.save(user);
    }
}
