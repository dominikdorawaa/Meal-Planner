package com.calendories.server.recipeimport;

import org.junit.jupiter.api.Test;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RecipeImportWorkerTest {

    @Test
    void runsAtLeastOneImportAtATime() {
        assertThat(new RecipeImportWorker(0).concurrency()).isEqualTo(1);
        assertThat(new RecipeImportWorker(4).concurrency()).isEqualTo(4);
    }

    @Test
    void finishesRunningImportsAndDropsQueuedOnesWhenStopping() throws Exception {
        RecipeImportWorker worker = new RecipeImportWorker(1);
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch documentStarted = new CountDownLatch(1);
        AtomicInteger finished = new AtomicInteger();
        worker.execute(() -> {
            started.countDown();
            sleep();
            finished.incrementAndGet();
        });
        worker.execute(finished::incrementAndGet);
        worker.executeDocument(() -> {
            documentStarted.countDown();
            sleep();
            finished.incrementAndGet();
        });
        assertThat(documentStarted.await(5, TimeUnit.SECONDS)).isTrue();
        assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();

        worker.stop();

        assertThat(finished).hasValue(2);
        assertThatThrownBy(() -> worker.execute(finished::incrementAndGet))
                .isInstanceOf(RejectedExecutionException.class);
        assertThatThrownBy(() -> worker.executeDocument(finished::incrementAndGet))
                .isInstanceOf(RejectedExecutionException.class);
    }

    private static void sleep() {
        try {
            Thread.sleep(100);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }
}
