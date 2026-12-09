package com.mealories.server.auth;

import com.mealories.server.user.User;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;

import java.time.Instant;
import java.util.Base64;
import java.util.Date;

public final class ClerkTokens {

    public static final String ISSUER = "https://clerk.mealories.test";
    public static final String ORIGIN = "http://localhost:5173";

    private static final RSAKey KEY = generateKey();
    private static final RSAKey OTHER_KEY = generateKey();

    private ClerkTokens() {
    }

    public static String publicKeyPem() {
        try {
            return "-----BEGIN PUBLIC KEY-----\n"
                    + Base64.getMimeEncoder().encodeToString(KEY.toRSAPublicKey().getEncoded())
                    + "\n-----END PUBLIC KEY-----";
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    public static Builder token(String clerkUserId) {
        return new Builder(clerkUserId);
    }

    public static String forUser(User user) {
        return token("user_test_" + user.getId()).email(user.getEmail(), true).build();
    }

    private static RSAKey generateKey() {
        try {
            return new RSAKeyGenerator(2048).generate();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    public static final class Builder {
        private final JWTClaimsSet.Builder claims;
        private RSAKey signingKey = KEY;

        private Builder(String clerkUserId) {
            Instant now = Instant.now();
            claims = new JWTClaimsSet.Builder()
                    .subject(clerkUserId)
                    .issuer(ISSUER)
                    .claim("azp", ORIGIN)
                    .claim("sts", "active")
                    .issueTime(Date.from(now))
                    .notBeforeTime(Date.from(now.minusSeconds(5)))
                    .expirationTime(Date.from(now.plusSeconds(60)));
        }

        public Builder email(String email, boolean verified) {
            claims.claim("email", email).claim("email_verified", verified);
            return this;
        }

        public Builder claim(String name, Object value) {
            claims.claim(name, value);
            return this;
        }

        public Builder issuer(String issuer) {
            claims.issuer(issuer);
            return this;
        }

        public Builder expiredAt(Instant expiration) {
            claims.issueTime(Date.from(expiration.minusSeconds(60)))
                    .notBeforeTime(Date.from(expiration.minusSeconds(60)))
                    .expirationTime(Date.from(expiration));
            return this;
        }

        public Builder signedWithUnknownKey() {
            signingKey = OTHER_KEY;
            return this;
        }

        public String build() {
            try {
                SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(signingKey.getKeyID()).build(), claims.build());
                jwt.sign(new RSASSASigner(signingKey));
                return jwt.serialize();
            } catch (JOSEException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}
