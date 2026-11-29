package com.calendories.server.recipeimport;

import com.calendories.server.handler.ApiException;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RecipeImportQuotaTest {

    private static final Instant NOW = Instant.parse("2026-11-29T21:30:00Z");
    private static final Instant DAY_START = Instant.parse("2026-11-29T00:00:00Z");
    private static final Instant NEXT_DAY = Instant.parse("2026-11-30T00:00:00Z");
    private static final UUID USER = UUID.randomUUID();

    private final RecipeImportAttemptRepository repository = mock(RecipeImportAttemptRepository.class);
    private final RecipeImportQuota quota = new RecipeImportQuota(repository, 5, 50, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void countsOnlySuccessfulImportsOfTheCurrentUtcDay() {
        when(repository.countByUserIdAndSucceededTrueAndCreatedAtGreaterThanEqual(USER, DAY_START)).thenReturn(2L);
        when(repository.countByCreatedAtGreaterThanEqual(DAY_START)).thenReturn(10L);

        assertThat(quota.status(USER)).isEqualTo(new ImportQuotaStatus(3, 5, NEXT_DAY, true));
        assertThatCode(() -> quota.ensureAllowed(USER)).doesNotThrowAnyException();
    }

    @Test
    void blocksUserAfterDailyLimit() {
        when(repository.countByUserIdAndSucceededTrueAndCreatedAtGreaterThanEqual(USER, DAY_START)).thenReturn(7L);

        assertThat(quota.status(USER).remaining()).isZero();
        assertThatThrownBy(() -> quota.ensureAllowed(USER))
                .isInstanceOfSatisfying(ApiException.class,
                        exception -> assertThat(exception.getMessageKey()).isEqualTo(RecipeImportQuota.USER_LIMIT_REACHED));
    }

    @Test
    void blocksEveryoneAfterAppDailyLimit() {
        when(repository.countByCreatedAtGreaterThanEqual(DAY_START)).thenReturn(50L);

        assertThat(quota.status(USER).available()).isFalse();
        assertThatThrownBy(() -> quota.ensureAllowed(USER))
                .isInstanceOfSatisfying(ApiException.class,
                        exception -> assertThat(exception.getMessageKey()).isEqualTo(RecipeImportQuota.UNAVAILABLE_TODAY));
    }

    @Test
    void staysUnavailableUntilNextDayAfterProviderLimit() {
        quota.markExhaustedForToday();

        assertThat(quota.status(USER).available()).isFalse();

        RecipeImportQuota tomorrow = new RecipeImportQuota(repository, 5, 50, Clock.fixed(NEXT_DAY, ZoneOffset.UTC));
        assertThat(tomorrow.status(USER).available()).isTrue();
    }

    @Test
    void recordsAttemptWithCurrentTime() {
        quota.record(USER, true);

        ArgumentCaptor<RecipeImportAttempt> attempt = ArgumentCaptor.forClass(RecipeImportAttempt.class);
        verify(repository).save(attempt.capture());
        assertThat(attempt.getValue().getUserId()).isEqualTo(USER);
        assertThat(attempt.getValue().isSucceeded()).isTrue();
        assertThat(attempt.getValue().getCreatedAt()).isEqualTo(NOW);
    }

    @Test
    void springConstructorUsesSystemClock() {
        RecipeImportQuota systemQuota = new RecipeImportQuota(repository, 5, 50);
        when(repository.countByUserIdAndSucceededTrueAndCreatedAtGreaterThanEqual(eq(USER), any())).thenReturn(0L);

        assertThat(systemQuota.status(USER).resetsAt()).isAfter(Instant.now());
    }
}
