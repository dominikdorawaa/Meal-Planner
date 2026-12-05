package com.calendories.server.recipeimport;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RecipeImportRepository extends JpaRepository<RecipeImport, UUID> {

    List<RecipeImport> findByUserIdAndResolvedAtIsNullAndCreatedAtGreaterThanOrderByCreatedAt(UUID userId, Instant since);

    long countByUserIdAndResolvedAtIsNullAndStatusInAndCreatedAtGreaterThan(UUID userId,
                                                                           Collection<RecipeImportStatus> statuses,
                                                                           Instant since);

    Optional<RecipeImport> findByIdAndUserId(UUID id, UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select recipeImport from RecipeImport recipeImport where recipeImport.id = :id")
    Optional<RecipeImport> findLockedById(UUID id);

    List<RecipeImport> findByStatusInAndCreatedAtLessThan(Collection<RecipeImportStatus> statuses, Instant before);

    List<RecipeImport> findByStatusInAndStartedAtLessThan(Collection<RecipeImportStatus> statuses, Instant before);

    @Query("select recipeImport from RecipeImport recipeImport where recipeImport.createdAt < :expiredBefore"
            + " or recipeImport.resolvedAt < :resolvedBefore")
    List<RecipeImport> findFinishedWith(Instant expiredBefore, Instant resolvedBefore);
}
