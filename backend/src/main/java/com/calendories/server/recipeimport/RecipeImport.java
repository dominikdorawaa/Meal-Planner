package com.calendories.server.recipeimport;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "recipe_imports")
@Getter
@Setter
@NoArgsConstructor
public class RecipeImport {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "attempt_id")
    private UUID attemptId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private RecipeImportStatus status;

    @Column(nullable = false, length = 20)
    private String language;

    @JdbcTypeCode(SqlTypes.JSON)
    private String items;

    @Column(name = "source_label")
    private String sourceLabel;

    @Column(name = "error_key", length = 100)
    private String errorKey;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "finished_at")
    private Instant finishedAt;

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    RecipeImport(UUID userId, UUID attemptId, String language, Instant createdAt) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.attemptId = attemptId;
        this.language = language;
        this.status = RecipeImportStatus.QUEUED;
        this.createdAt = createdAt;
    }
}
