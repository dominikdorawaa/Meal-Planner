package com.mealories.server.recipeimport;

import com.mealories.server.handler.ApiException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Service
public class RecipeImportQuota {

    static final String USER_LIMIT_REACHED = "recipe-import.user-limit-reached";
    static final String TOO_MANY_FAILURES = "recipe-import.too-many-failures";
    static final String UNAVAILABLE_TODAY = "recipe-import.unavailable-today";
    static final Duration ATTEMPT_RETENTION = Duration.ofDays(30);
    static final List<ImportAttemptStatus> PROVIDER_REQUESTS =
            List.of(ImportAttemptStatus.PENDING, ImportAttemptStatus.SUCCEEDED, ImportAttemptStatus.FAILED,
                    ImportAttemptStatus.EXTRA_REQUEST);
    static final List<ImportAttemptStatus> FAILURES =
            List.of(ImportAttemptStatus.FAILED, ImportAttemptStatus.SOURCE_FAILED);

    private final RecipeImportAttemptRepository repository;
    private final int userDailyLimit;
    private final int userDailyFailureLimit;
    private final int appDailyLimit;
    private final Clock clock;

    @Autowired
    public RecipeImportQuota(RecipeImportAttemptRepository repository,
                             @Value("${recipe-import.user-daily-limit:5}") int userDailyLimit,
                             @Value("${recipe-import.user-daily-failure-limit:10}") int userDailyFailureLimit,
                             @Value("${recipe-import.app-daily-limit:50}") int appDailyLimit) {
        this(repository, userDailyLimit, userDailyFailureLimit, appDailyLimit, Clock.systemUTC());
    }

    RecipeImportQuota(RecipeImportAttemptRepository repository, int userDailyLimit, int userDailyFailureLimit,
                      int appDailyLimit, Clock clock) {
        this.repository = repository;
        this.userDailyLimit = userDailyLimit;
        this.userDailyFailureLimit = userDailyFailureLimit;
        this.appDailyLimit = appDailyLimit;
        this.clock = clock;
    }

    public ImportQuotaStatus status(UUID userId) {
        Instant dayStart = dayStart();
        return new ImportQuotaStatus(remaining(userId, dayStart), userDailyLimit, dayStart.plus(1, ChronoUnit.DAYS),
                appAvailable(dayStart));
    }

    public void check(UUID userId) {
        Instant dayStart = dayStart();
        if (!appAvailable(dayStart)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, UNAVAILABLE_TODAY);
        }
        if (remaining(userId, dayStart) == 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, USER_LIMIT_REACHED);
        }
        if (repository.countByUserIdAndStatusInAndCreatedAtGreaterThanEqual(userId, FAILURES, dayStart)
                >= userDailyFailureLimit) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, TOO_MANY_FAILURES);
        }
    }

    public synchronized RecipeImportAttempt start(UUID userId) {
        check(userId);
        return repository.save(new RecipeImportAttempt(userId, ImportAttemptStatus.PENDING, clock.instant()));
    }

    public synchronized boolean useExtraRequest(UUID userId) {
        if (!appAvailable(dayStart())) {
            return false;
        }
        repository.save(new RecipeImportAttempt(userId, ImportAttemptStatus.EXTRA_REQUEST, clock.instant()));
        return true;
    }

    public void recordProviderLimit(UUID userId) {
        repository.save(new RecipeImportAttempt(userId, ImportAttemptStatus.PROVIDER_LIMIT, clock.instant()));
    }

    public void finish(RecipeImportAttempt attempt, ImportAttemptStatus outcome) {
        attempt.finish(outcome);
        repository.save(attempt);
    }

    @Scheduled(cron = "${recipe-import.cleanup-cron:0 15 3 * * *}", zone = "UTC")
    public void deleteOldAttempts() {
        repository.deleteCreatedBefore(clock.instant().minus(ATTEMPT_RETENTION));
    }

    private int remaining(UUID userId, Instant dayStart) {
        long used = repository.countByUserIdAndStatusAndCreatedAtGreaterThanEqual(userId, ImportAttemptStatus.SUCCEEDED, dayStart)
                + repository.countByUserIdAndStatusAndCreatedAtGreaterThanEqual(userId, ImportAttemptStatus.PENDING, dayStart);
        return (int) Math.max(0, userDailyLimit - used);
    }

    private boolean appAvailable(Instant dayStart) {
        return !repository.existsByStatusAndCreatedAtGreaterThanEqual(ImportAttemptStatus.PROVIDER_LIMIT, dayStart)
                && repository.countByStatusInAndCreatedAtGreaterThanEqual(PROVIDER_REQUESTS, dayStart) < appDailyLimit;
    }

    private Instant dayStart() {
        return clock.instant().atZone(ZoneOffset.UTC).truncatedTo(ChronoUnit.DAYS).toInstant();
    }
}
