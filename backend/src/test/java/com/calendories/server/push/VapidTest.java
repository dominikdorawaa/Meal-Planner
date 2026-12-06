package com.calendories.server.push;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.time.Instant;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;

class VapidTest {

    private static final TestVapidKeys KEYS = TestVapidKeys.generate();

    @Test
    void signsATokenForThePushService() {
        String header = KEYS.vapid().authorization(URI.create("https://push.example.com:8443/send/1?key=2"));

        assertThat(header).startsWith("vapid t=").endsWith(", k=" + KEYS.publicKey());
        String claims = header.substring("vapid t=".length()).split("\\.")[1];
        JsonNode token = JsonMapper.builder().build().readTree(Base64.getUrlDecoder().decode(claims));
        assertThat(token.get("aud").isString()).isTrue();
        assertThat(token.get("aud").asString()).isEqualTo("https://push.example.com:8443");
        assertThat(token.get("sub").asString()).isEqualTo(TestVapidKeys.SUBJECT);
        assertThat(Instant.ofEpochSecond(token.get("exp").asLong()))
                .isBetween(Instant.now(), Instant.now().plusSeconds(24 * 3600));
    }

    @Test
    void staysOffWithoutCorrectSettings() {
        assertOff(new Vapid("", "", ""));
        assertOff(new Vapid(KEYS.publicKey(), KEYS.privateKey(), "push@example.com"));
        assertOff(new Vapid(KEYS.publicKey(), "", TestVapidKeys.SUBJECT));
        assertOff(new Vapid(KEYS.publicKey(), "not a key", TestVapidKeys.SUBJECT));
        assertOff(new Vapid(TestVapidKeys.generate().publicKey(), KEYS.privateKey(), TestVapidKeys.SUBJECT));
    }

    private static void assertOff(Vapid vapid) {
        assertThat(vapid.enabled()).isFalse();
        assertThat(vapid.publicKey()).isNull();
    }
}
