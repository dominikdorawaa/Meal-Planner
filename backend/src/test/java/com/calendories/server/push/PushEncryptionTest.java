package com.calendories.server.push;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PushEncryptionTest {

    private static final byte[] CONTENT = "When I grow up, I want to be a watermelon".getBytes(StandardCharsets.UTF_8);
    private static final byte[] RECEIVER = decode(
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4");
    private static final byte[] AUTH = decode("BTBZMqHH6r4Tts7J_aSIgg");

    @Test
    void matchesTheExampleFromRfc8291() throws Exception {
        KeyPair sender = new KeyPair(
                P256.publicKey(decode("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8")),
                P256.privateKey(decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")));

        byte[] encrypted = PushEncryption.encrypt(CONTENT, RECEIVER, AUTH, sender, decode("DGv6ra1nlYgDCS1FRnbzlw"));

        assertThat(TestVapidKeys.encode(encrypted)).isEqualTo("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml"
                + "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNW"
                + "QexSgSxsj_Qulcy4a-fN");
    }

    @Test
    void encryptsEveryMessageDifferently() throws Exception {
        assertThat(PushEncryption.encrypt(CONTENT, RECEIVER, AUTH))
                .isNotEqualTo(PushEncryption.encrypt(CONTENT, RECEIVER, AUTH));
    }

    @Test
    void rejectsKeysInAnotherFormat() {
        assertThatThrownBy(() -> P256.publicKey(new byte[10])).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> P256.publicKey(new byte[65])).isInstanceOf(IllegalArgumentException.class);
    }

    private static byte[] decode(String value) {
        return Base64.getUrlDecoder().decode(value);
    }
}
