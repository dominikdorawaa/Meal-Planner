package com.calendories.server.recipeimport;

import com.calendories.server.handler.ApiException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Service
public class RecipeImportQuota {

    static final String USER_LIMIT_REACHED = "recipe-import.user-limit-reached";
    static final String UNAVAILABLE_TODAY = "recipe-import.unavailable-today";

    private final RecipeImportAttemptRepository repository;
    private final int userDailyLimit;
    private final int appDailyLimit;
    private final Clock clock;
    private volatile Instant exhaustedUntil = Instant.MIN;

    @Autowired
    public RecipeImportQuota(RecipeImportAttemptRepository repository,
                             @Value("${recipe-import.user-daily-limit:5}") int userDailyLimit,
                             @Value("${recipe-import.app-daily-limit:50}") int appDailyLimit) {
        this(repository, userDailyLimit, appDailyLimit, Clock.systemUTC());
    }

    RecipeImportQuota(RecipeImportAttemptRepository repository, int userDailyLimit, int appDailyLimit, Clock clock) {
        this.repository = repository;
        this.userDailyLimit = userDailyLimit;
        this.appDailyLimit = appDailyLimit;
        this.clock = clock;
    }

    public ImportQuotaStatus status(UUID userId) {
        Instant dayStart = dayStart();
        long used = repository.countByUserIdAndSucceededTrueAndCreatedAtGreaterThanEqual(userId, dayStart);
        int remaining = (int) Math.max(0, userDailyLimit - used);
        return new ImportQuotaStatus(remaining, userDailyLimit, dayStart.plus(1, ChronoUnit.DAYS), appAvailable(dayStart));
    }

    public void ensureAllowed(UUID userId) {
        ImportQuotaStatus status = status(userId);
        if (!status.available()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, UNAVAILABLE_TODAY);
        }
        if (status.remaining() == 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, USER_LIMIT_REACHED);
        }
    }

    public void record(UUID userId, boolean succeeded) {
        repository.save(new RecipeImportAttempt(userId, succeeded, clock.instant()));
    }

    public void markExhaustedForToday() {
        exhaustedUntil = dayStart().plus(1, ChronoUnit.DAYS);
    }

    private boolean appAvailable(Instant dayStart) {
        return !clock.instant().isBefore(exhaustedUntil) && repository.countByCreatedAtGreaterThanEqual(dayStart) < appDailyLimit;
    }

    private Instant dayStart() {
        return clock.instant().atZone(ZoneOffset.UTC).truncatedTo(ChronoUnit.DAYS).toInstant();
    }
}
