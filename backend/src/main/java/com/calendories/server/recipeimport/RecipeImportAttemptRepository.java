package com.calendories.server.recipeimport;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface RecipeImportAttemptRepository extends JpaRepository<RecipeImportAttempt, UUID> {

    long countByStatusInAndCreatedAtGreaterThanEqual(Collection<ImportAttemptStatus> statuses, Instant since);

    long countByUserIdAndStatusAndCreatedAtGreaterThanEqual(UUID userId, ImportAttemptStatus status, Instant since);

    long countByUserIdAndStatusInAndCreatedAtGreaterThanEqual(UUID userId, Collection<ImportAttemptStatus> statuses,
                                                              Instant since);

    boolean existsByStatusAndCreatedAtGreaterThanEqual(ImportAttemptStatus status, Instant since);

    List<RecipeImportAttempt> findByStatusAndCreatedAtLessThan(ImportAttemptStatus status, Instant before);
}
