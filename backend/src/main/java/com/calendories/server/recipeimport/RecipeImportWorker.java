package com.calendories.server.recipeimport;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Slf4j
@Component
public class RecipeImportWorker {

    static final Duration SHUTDOWN_WAIT = Duration.ofSeconds(25);

    private final ThreadPoolExecutor executor;

    public RecipeImportWorker(@Value("${recipe-import.concurrency:4}") int concurrency) {
        int threads = Math.max(1, concurrency);
        this.executor = new ThreadPoolExecutor(threads, threads, 0, TimeUnit.MILLISECONDS, new LinkedBlockingQueue<>(),
                Thread.ofVirtual().name("recipe-import-", 0).factory());
    }

    void execute(Runnable task) {
        executor.execute(task);
    }

    int concurrency() {
        return executor.getMaximumPoolSize();
    }

    @PreDestroy
    void stop() throws InterruptedException {
        int dropped = executor.getQueue().size();
        executor.getQueue().clear();
        executor.shutdown();
        if (!executor.awaitTermination(SHUTDOWN_WAIT.toMillis(), TimeUnit.MILLISECONDS)) {
            log.warn("Recipe imports still running at shutdown");
        }
        if (dropped > 0) {
            log.warn("Dropped {} queued recipe imports at shutdown", dropped);
        }
    }
}
