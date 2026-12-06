package com.calendories.server.push;

import javax.crypto.Cipher;
import javax.crypto.KDF;
import javax.crypto.KeyAgreement;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.HKDFParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;

final class PushEncryption {

    private static final int SALT_BYTES = 16;
    private static final int RECORD_SIZE = 4096;
    private static final int TAG_BITS = 128;
    private static final byte LAST_RECORD = 2;
    private static final SecureRandom RANDOM = new SecureRandom();

    private PushEncryption() {
    }

    static byte[] encrypt(byte[] content, byte[] receiverKey, byte[] auth) throws GeneralSecurityException {
        byte[] salt = new byte[SALT_BYTES];
        RANDOM.nextBytes(salt);
        return encrypt(content, receiverKey, auth, P256.generate(), salt);
    }

    static byte[] encrypt(byte[] content, byte[] receiverKey, byte[] auth, KeyPair sender, byte[] salt)
            throws GeneralSecurityException {
        byte[] senderKey = P256.encode((ECPublicKey) sender.getPublic());
        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(sender.getPrivate());
        agreement.doPhase(P256.publicKey(receiverKey), true);

        byte[] keyInfo = join(info("WebPush: info"), receiverKey, senderKey);
        byte[] secret = derive(agreement.generateSecret(), auth, keyInfo, 32);
        byte[] contentKey = derive(secret, salt, info("Content-Encoding: aes128gcm"), 16);
        byte[] nonce = derive(secret, salt, info("Content-Encoding: nonce"), 12);

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(contentKey, "AES"), new GCMParameterSpec(TAG_BITS, nonce));
        byte[] encrypted = cipher.doFinal(join(content, new byte[]{LAST_RECORD}));
        byte[] recordSize = ByteBuffer.allocate(Integer.BYTES).putInt(RECORD_SIZE).array();
        return join(salt, recordSize, new byte[]{(byte) senderKey.length}, senderKey, encrypted);
    }

    private static byte[] derive(byte[] secret, byte[] salt, byte[] info, int length) throws GeneralSecurityException {
        return KDF.getInstance("HKDF-SHA256")
                .deriveData(HKDFParameterSpec.ofExtract().addIKM(secret).addSalt(salt).thenExpand(info, length));
    }

    private static byte[] info(String label) {
        return (label + "\0").getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] join(byte[]... parts) {
        int length = 0;
        for (byte[] part : parts) {
            length += part.length;
        }
        ByteBuffer joined = ByteBuffer.allocate(length);
        for (byte[] part : parts) {
            joined.put(part);
        }
        return joined.array();
    }
}
