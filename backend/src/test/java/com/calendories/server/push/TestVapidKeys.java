package com.calendories.server.push;

import java.math.BigInteger;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Base64;

record TestVapidKeys(String publicKey, String privateKey) {

    static final String SUBJECT = "mailto:push@example.com";

    static TestVapidKeys generate() {
        try {
            KeyPair pair = P256.generate();
            BigInteger secret = ((ECPrivateKey) pair.getPrivate()).getS();
            return new TestVapidKeys(encode(P256.encode((ECPublicKey) pair.getPublic())), encode(secret.toByteArray()));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException(exception);
        }
    }

    Vapid vapid() {
        return new Vapid(publicKey, privateKey, SUBJECT);
    }

    static String encode(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
