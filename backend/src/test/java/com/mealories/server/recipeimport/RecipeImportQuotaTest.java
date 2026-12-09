package com.mealories.server.recipeimport;

import com.mealories.server.handler.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RecipeImportQuotaTest {

    private static final Instant NOW = Instant.parse("2026-11-29T21:30:00Z");
    private static final Instant DAY_START = Instant.parse("2026-11-29T00:00:00Z");
    private static final Instant NEXT_DAY = Instant.parse("2026-11-30T00:00:00Z");
    private static final UUID USER = UUID.randomUUID();

    private final RecipeImportAttemptRepository repository = mock(RecipeImportAttemptRepository.class);
    private final RecipeImportQuota quota = new RecipeImportQuota(repository, 5, 10, 50, Clock.fixed(NOW, ZoneOffset.UTC));

    private void userAttempts(ImportAttemptStatus status, Instant since, long count) {
        when(repository.countByUserIdAndStatusAndCreatedAtGreaterThanEqual(USER, status, since)).thenReturn(count);
    }

    private static ApiException rejection(Runnable call) {
        try {
            call.run();
        } catch (ApiException exception) {
            return exception;
        }
        throw new AssertionError("Expected the import to be rejected");
    }

    @BeforeEach
    void savesWhatItGets() {
        when(repository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void countsSuccessfulAndUnfinishedImportsOfTheCurrentUtcDay() {
        userAttempts(ImportAttemptStatus.SUCCEEDED, DAY_START, 2);
        userAttempts(ImportAttemptStatus.PENDING, DAY_START, 1);
        when(repository.countByStatusInAndCreatedAtGreaterThanEqual(RecipeImportQuota.PROVIDER_REQUESTS, DAY_START)).thenReturn(10L);

        assertThat(quota.status(USER)).isEqualTo(new ImportQuotaStatus(2, 5, NEXT_DAY, true));
    }

    @Test
    void reservesAPendingAttemptBeforeReading() {
        RecipeImportAttempt attempt = quota.start(USER);

        assertThat(attempt.getUserId()).isEqualTo(USER);
        assertThat(attempt.getStatus()).isEqualTo(ImportAttemptStatus.PENDING);
        assertThat(attempt.getCreatedAt()).isEqualTo(NOW);
    }

    @Test
    void finishesAttemptWithItsOutcome() {
        RecipeImportAttempt attempt = quota.start(USER);

        quota.finish(attempt, ImportAttemptStatus.SUCCEEDED);

        assertThat(attempt.getStatus()).isEqualTo(ImportAttemptStatus.SUCCEEDED);
        verify(repository, times(2)).save(attempt);
    }

    @Test
    void blocksUserWhenImportsInProgressFillTheLimit() {
        userAttempts(ImportAttemptStatus.SUCCEEDED, DAY_START, 3);
        userAttempts(ImportAttemptStatus.PENDING, DAY_START, 2);

        assertThat(rejection(() -> quota.start(USER)).getMessageKey()).isEqualTo(RecipeImportQuota.USER_LIMIT_REACHED);
        verify(repository, never()).save(any());
    }

    @Test
    void neverShowsNegativeRemainingImports() {
        userAttempts(ImportAttemptStatus.SUCCEEDED, DAY_START, 7);

        assertThat(quota.status(USER).remaining()).isZero();
    }

    @Test
    void blocksUserAfterTooManyFailedAttempts() {
        when(repository.countByUserIdAndStatusInAndCreatedAtGreaterThanEqual(USER, RecipeImportQuota.FAILURES, DAY_START))
                .thenReturn(10L);

        assertThat(rejection(() -> quota.start(USER)).getMessageKey()).isEqualTo(RecipeImportQuota.TOO_MANY_FAILURES);
    }

    @Test
    void countsUnreadableSourcesAsFailuresButNotAsProviderRequests() {
        assertThat(RecipeImportQuota.FAILURES).contains(ImportAttemptStatus.SOURCE_FAILED);
        assertThat(RecipeImportQuota.PROVIDER_REQUESTS).doesNotContain(ImportAttemptStatus.SOURCE_FAILED);
    }

    @Test
    void blocksEveryoneAfterAppDailyLimit() {
        when(repository.countByStatusInAndCreatedAtGreaterThanEqual(RecipeImportQuota.PROVIDER_REQUESTS, DAY_START)).thenReturn(50L);

        assertThat(quota.status(USER).available()).isFalse();
        assertThat(rejection(() -> quota.start(USER)).getMessageKey()).isEqualTo(RecipeImportQuota.UNAVAILABLE_TODAY);
    }

    @Test
    void recordsEachExtraProviderRequestOnTheDayItIsMade() {
        assertThat(quota.useExtraRequest(USER)).isTrue();

        ArgumentCaptor<RecipeImportAttempt> saved = ArgumentCaptor.forClass(RecipeImportAttempt.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getStatus()).isEqualTo(ImportAttemptStatus.EXTRA_REQUEST);
        assertThat(saved.getValue().getCreatedAt()).isEqualTo(NOW);
        assertThat(saved.getValue().getUserId()).isEqualTo(USER);
        assertThat(RecipeImportQuota.PROVIDER_REQUESTS).contains(ImportAttemptStatus.EXTRA_REQUEST);
    }

    @Test
    void refusesExtraProviderRequestsAfterAppDailyLimit() {
        when(repository.countByStatusInAndCreatedAtGreaterThanEqual(RecipeImportQuota.PROVIDER_REQUESTS, DAY_START)).thenReturn(50L);

        assertThat(quota.useExtraRequest(USER)).isFalse();

        verify(repository, never()).save(any());
    }

    @Test
    void recordsProviderLimitReachedDuringMatching() {
        quota.recordProviderLimit(USER);

        ArgumentCaptor<RecipeImportAttempt> saved = ArgumentCaptor.forClass(RecipeImportAttempt.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getStatus()).isEqualTo(ImportAttemptStatus.PROVIDER_LIMIT);
        assertThat(saved.getValue().getCreatedAt()).isEqualTo(NOW);
    }

    @Test
    void staysUnavailableForTheDayAfterProviderLimit() {
        when(repository.existsByStatusAndCreatedAtGreaterThanEqual(ImportAttemptStatus.PROVIDER_LIMIT, DAY_START)).thenReturn(true);

        assertThat(quota.status(USER).available()).isFalse();
        assertThatThrownBy(() -> quota.start(USER)).isInstanceOf(ApiException.class);
    }

    @Test
    void countsPendingFromTheDayStartRightAfterMidnight() {
        Instant justAfterMidnight = NEXT_DAY.plusSeconds(30);
        RecipeImportQuota early = new RecipeImportQuota(repository, 5, 10, 50, Clock.fixed(justAfterMidnight, ZoneOffset.UTC));

        early.status(USER);

        verify(repository).countByUserIdAndStatusAndCreatedAtGreaterThanEqual(USER, ImportAttemptStatus.PENDING, NEXT_DAY);
    }

    @Test
    void springConstructorUsesSystemClock() {
        RecipeImportQuota systemQuota = new RecipeImportQuota(repository, 5, 10, 50);
        when(repository.countByUserIdAndStatusAndCreatedAtGreaterThanEqual(eq(USER), any(), any())).thenReturn(0L);

        assertThat(systemQuota.status(USER).resetsAt()).isAfter(Instant.now());
    }

    @Test
    void deletesAttemptsOlderThanThirtyDays() {
        quota.deleteOldAttempts();

        verify(repository).deleteCreatedBefore(Instant.parse("2026-10-30T21:30:00Z"));
    }
}
