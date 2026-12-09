package com.mealories.server;

import com.mealories.server.auth.ClerkTokens;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    static final String POSTGRES_IMAGE = "postgres:18.6-alpine";

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgresContainer() {
        return new PostgreSQLContainer(DockerImageName.parse(POSTGRES_IMAGE));
    }

    @Bean
    DynamicPropertyRegistrar clerkTestKeys() {
        return TestcontainersConfiguration::clerkProperties;
    }

    public static void clerkProperties(DynamicPropertyRegistry registry) {
        registry.add("clerk.issuer", () -> ClerkTokens.ISSUER);
        registry.add("clerk.jwt-key", ClerkTokens::publicKeyPem);
    }
}
