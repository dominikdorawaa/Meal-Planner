package com.calendories.server.recipeimport;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "recipe_import_attempts")
@Getter
@NoArgsConstructor
public class RecipeImportAttempt {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ImportAttemptStatus status;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "provider_requests", nullable = false)
    private int providerRequests = 1;

    RecipeImportAttempt(UUID userId, ImportAttemptStatus status, Instant createdAt) {
        this.userId = userId;
        this.status = status;
        this.createdAt = createdAt;
    }

    void countProviderRequest() {
        providerRequests++;
    }

    void finish(ImportAttemptStatus outcome) {
        this.status = outcome;
    }
}
