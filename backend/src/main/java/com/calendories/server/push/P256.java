package com.calendories.server.push;

import java.math.BigInteger;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;

final class P256 {

    static final int PUBLIC_KEY_BYTES = 65;
    private static final int COORDINATE_BYTES = 32;
    private static final byte UNCOMPRESSED = 4;
    private static final ECGenParameterSpec CURVE = new ECGenParameterSpec("secp256r1");

    private P256() {
    }

    static KeyPair generate() throws GeneralSecurityException {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(CURVE);
        return generator.generateKeyPair();
    }

    static ECPublicKey publicKey(byte[] encoded) {
        if (encoded.length != PUBLIC_KEY_BYTES || encoded[0] != UNCOMPRESSED) {
            throw new IllegalArgumentException("Not an uncompressed P-256 public key");
        }
        ECPoint point = new ECPoint(new BigInteger(1, Arrays.copyOfRange(encoded, 1, 1 + COORDINATE_BYTES)),
                new BigInteger(1, Arrays.copyOfRange(encoded, 1 + COORDINATE_BYTES, PUBLIC_KEY_BYTES)));
        try {
            return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(point, parameters()));
        } catch (GeneralSecurityException exception) {
            throw new IllegalArgumentException("Invalid P-256 public key", exception);
        }
    }

    static ECPrivateKey privateKey(byte[] encoded) {
        try {
            return (ECPrivateKey) KeyFactory.getInstance("EC")
                    .generatePrivate(new ECPrivateKeySpec(new BigInteger(1, encoded), parameters()));
        } catch (GeneralSecurityException exception) {
            throw new IllegalArgumentException("Invalid P-256 private key", exception);
        }
    }

    static byte[] encode(ECPublicKey key) {
        byte[] encoded = new byte[PUBLIC_KEY_BYTES];
        encoded[0] = UNCOMPRESSED;
        copy(key.getW().getAffineX(), encoded, 1 + COORDINATE_BYTES);
        copy(key.getW().getAffineY(), encoded, PUBLIC_KEY_BYTES);
        return encoded;
    }

    private static void copy(BigInteger coordinate, byte[] target, int end) {
        byte[] bytes = coordinate.toByteArray();
        int length = Math.min(bytes.length, COORDINATE_BYTES);
        System.arraycopy(bytes, bytes.length - length, target, end - length, length);
    }

    private static ECParameterSpec parameters() throws GeneralSecurityException {
        AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
        parameters.init(CURVE);
        return parameters.getParameterSpec(ECParameterSpec.class);
    }
}
