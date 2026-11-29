package com.calendories.server.recipeimport;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.UUID;

public interface RecipeImportAttemptRepository extends JpaRepository<RecipeImportAttempt, UUID> {

    @Query("SELECT COALESCE(SUM(a.providerRequests), 0) FROM RecipeImportAttempt a "
            + "WHERE a.status IN :statuses AND a.createdAt >= :since")
    long sumProviderRequests(@Param("statuses") Collection<ImportAttemptStatus> statuses, @Param("since") Instant since);

    long countByUserIdAndStatusAndCreatedAtGreaterThanEqual(UUID userId, ImportAttemptStatus status, Instant since);

    boolean existsByStatusAndCreatedAtGreaterThanEqual(ImportAttemptStatus status, Instant since);
}
