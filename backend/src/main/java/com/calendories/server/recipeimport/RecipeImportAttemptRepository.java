package com.calendories.server.recipeimport;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.UUID;

public interface RecipeImportAttemptRepository extends JpaRepository<RecipeImportAttempt, UUID> {

    long countByCreatedAtGreaterThanEqual(Instant since);

    long countByUserIdAndSucceededTrueAndCreatedAtGreaterThanEqual(UUID userId, Instant since);
}
