package com.calendories.server.recipeimport;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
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

    @Column(nullable = false)
    private boolean succeeded;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    RecipeImportAttempt(UUID userId, boolean succeeded, Instant createdAt) {
        this.userId = userId;
        this.succeeded = succeeded;
        this.createdAt = createdAt;
    }
}
