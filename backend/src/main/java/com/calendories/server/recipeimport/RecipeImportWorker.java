package com.calendories.server.recipeimport;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Slf4j
@Component
public class RecipeImportWorker {

    static final Duration SHUTDOWN_WAIT = Duration.ofSeconds(25);
    static final int DOCUMENT_CONCURRENCY = 2;

    private final ThreadPoolExecutor executor;
    private final ThreadPoolExecutor documentExecutor;

    public RecipeImportWorker(@Value("${recipe-import.concurrency:4}") int concurrency) {
        this.executor = executor("recipe-import-", Math.max(1, concurrency));
        this.documentExecutor = executor("recipe-document-import-", DOCUMENT_CONCURRENCY);
    }

    private static ThreadPoolExecutor executor(String name, int threads) {
        return new ThreadPoolExecutor(threads, threads, 0, TimeUnit.MILLISECONDS, new LinkedBlockingQueue<>(),
                Thread.ofVirtual().name(name, 0).factory());
    }

    void execute(Runnable task) {
        executor.execute(task);
    }

    void executeDocument(Runnable task) {
        documentExecutor.execute(task);
    }

    int concurrency() {
        return executor.getMaximumPoolSize();
    }

    @PreDestroy
    void stop() throws InterruptedException {
        List<ThreadPoolExecutor> executors = List.of(executor, documentExecutor);
        int dropped = 0;
        for (ThreadPoolExecutor stopped : executors) {
            dropped += stopped.getQueue().size();
            stopped.getQueue().clear();
            stopped.shutdown();
        }
        long deadline = System.nanoTime() + SHUTDOWN_WAIT.toNanos();
        for (ThreadPoolExecutor stopped : executors) {
            if (!stopped.awaitTermination(deadline - System.nanoTime(), TimeUnit.NANOSECONDS)) {
                log.warn("Recipe imports still running at shutdown");
            }
        }
        if (dropped > 0) {
            log.warn("Dropped {} queued recipe imports at shutdown", dropped);
        }
    }
}
