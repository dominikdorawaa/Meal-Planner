package com.mealories.server.recipeimport;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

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

    @Transactional
    @Modifying
    @Query("delete from RecipeImportAttempt attempt where attempt.createdAt < :before")
    int deleteCreatedBefore(Instant before);
}
