package com.mealories.server.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;

import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

@Component
public class ClerkTokenVerifier {

    private static final String ACTIVE_SESSION = "active";

    private final JwtDecoder decoder;

    public ClerkTokenVerifier(@Value("${clerk.issuer:}") String issuer,
                              @Value("${clerk.jwt-key:}") String publicKeyPem,
                              @Value("${corsAllowedOrigins}") String allowedOrigins) {
        this.decoder = issuer.isBlank() ? null : createDecoder(trimTrailingSlash(issuer.trim()), publicKeyPem, origins(allowedOrigins));
    }

    public Optional<ClerkIdentity> verify(String token) {
        if (decoder == null) {
            return Optional.empty();
        }
        try {
            Jwt jwt = decoder.decode(token);
            return Optional.of(new ClerkIdentity(jwt.getSubject(), jwt.getClaimAsString("email"),
                    Boolean.TRUE.equals(jwt.getClaimAsBoolean("email_verified"))));
        } catch (JwtException | IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    private static JwtDecoder createDecoder(String issuer, String publicKeyPem, Set<String> origins) {
        NimbusJwtDecoder decoder = publicKeyPem.isBlank()
                ? NimbusJwtDecoder.withJwkSetUri(issuer + "/.well-known/jwks.json").jwsAlgorithm(SignatureAlgorithm.RS256).build()
                : NimbusJwtDecoder.withPublicKey(parsePublicKey(publicKeyPem)).signatureAlgorithm(SignatureAlgorithm.RS256).build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(issuer),
                claim("sub", jwt -> jwt.getSubject() != null && !jwt.getSubject().isBlank()),
                claim("azp", jwt -> origins.contains(jwt.getClaimAsString("azp"))),
                claim("sts", jwt -> {
                    String status = jwt.getClaimAsString("sts");
                    return status == null || ACTIVE_SESSION.equals(status);
                })));
        return decoder;
    }

    private static OAuth2TokenValidator<Jwt> claim(String name, java.util.function.Predicate<Jwt> valid) {
        OAuth2Error error = new OAuth2Error("invalid_token", "Invalid " + name + " claim", null);
        return jwt -> valid.test(jwt) ? OAuth2TokenValidatorResult.success() : OAuth2TokenValidatorResult.failure(error);
    }

    private static RSAPublicKey parsePublicKey(String pem) {
        String base64 = pem.replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s", "");
        try {
            return (RSAPublicKey) KeyFactory.getInstance("RSA")
                    .generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(base64)));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("clerk.jwt-key is not a valid RSA public key", e);
        }
    }

    private static Set<String> origins(String allowedOrigins) {
        return Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .map(ClerkTokenVerifier::trimTrailingSlash)
                .collect(Collectors.toUnmodifiableSet());
    }

    private static String trimTrailingSlash(String value) {
        return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
    }
}
