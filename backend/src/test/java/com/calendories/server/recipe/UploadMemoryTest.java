package com.calendories.server.recipe;

import com.calendories.server.handler.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.util.unit.DataSize;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class UploadMemoryTest {

    private final UploadMemory memory = new UploadMemory(DataSize.ofKilobytes(10), Duration.ofMillis(20));

    private static List<MultipartFile> files(int... kilobytes) {
        return Arrays.stream(kilobytes)
                .<MultipartFile>mapToObj(size -> new MockMultipartFile("files", new byte[size * 1024]))
                .toList();
    }

    private void assertFull(List<MultipartFile> files) {
        assertThatThrownBy(() -> memory.reserve(files)).isInstanceOfSatisfying(ApiException.class, exception -> {
            assertThat(exception.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(exception.getMessageKey()).isEqualTo(UploadMemory.BUSY);
        });
    }

    @Test
    void refusesUploadsThatDoNotFitNextToTheOnesInProgress() {
        UploadMemory.Reservation first = memory.reserve(files(4, 3));

        assertFull(files(4));
        memory.reserve(files(3)).close();

        first.close();
        assertThatCode(() -> memory.reserve(files(10))).doesNotThrowAnyException();
    }

    @Test
    @Timeout(30)
    void letsASmallFileThroughWhileALargeOneWaits() throws Exception {
        UploadMemory patient = new UploadMemory(DataSize.ofKilobytes(10), Duration.ofSeconds(20));
        UploadMemory.Reservation running = patient.reserve(files(6));
        Thread waiting = Thread.ofVirtual().start(() -> patient.reserve(files(7)));
        while (waiting.getState() != Thread.State.TIMED_WAITING) {
            Thread.sleep(5);
        }

        assertThat(CompletableFuture.supplyAsync(() -> patient.reserve(files(1))).get(5, TimeUnit.SECONDS)).isNotNull();

        running.close();
        assertThat(waiting.join(Duration.ofSeconds(5))).isTrue();
    }

    @Test
    void releasesAReservationOnlyOnce() {
        memory.reserve(files(5));
        UploadMemory.Reservation second = memory.reserve(files(5));

        second.close();
        second.close();

        assertFull(files(6));
    }

    @Test
    void letsAFileAboveTheLimitThroughWhenNothingElseIsInProgress() {
        assertThatCode(() -> memory.reserve(files(30)).close()).doesNotThrowAnyException();
    }

    @Test
    void needsNoMemoryWithoutFiles() {
        memory.reserve(files(10));

        assertThatCode(() -> memory.reserve(null).close()).doesNotThrowAnyException();
        assertThatCode(() -> memory.reserve(List.of()).close()).doesNotThrowAnyException();
    }

    @Test
    void stopsWaitingWhenInterrupted() {
        memory.reserve(files(10));
        Thread.currentThread().interrupt();

        assertFull(files(1));
        assertThat(Thread.interrupted()).isTrue();
    }
}
