package com.calendories.server.recipe;

import com.calendories.server.handler.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

@Component
public class UploadMemory {

    static final String BUSY = "error.busy";

    public interface Reservation extends AutoCloseable {

        @Override
        void close();
    }

    private final long capacity;
    private final Duration maxWait;
    private long used;

    public UploadMemory(@Value("${uploads.memory-limit:24MB}") DataSize limit,
                        @Value("${uploads.max-wait:4s}") Duration maxWait) {
        this.capacity = limit.toBytes();
        this.maxWait = maxWait;
    }

    public Reservation reserve(List<MultipartFile> files) {
        long bytes = files == null ? 0 : files.stream().mapToLong(MultipartFile::getSize).sum();
        long needed = Math.min(capacity, bytes);
        if (!acquire(needed)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, BUSY);
        }
        AtomicBoolean released = new AtomicBoolean();
        return () -> {
            if (released.compareAndSet(false, true)) {
                release(needed);
            }
        };
    }

    private synchronized boolean acquire(long needed) {
        long deadline = System.nanoTime() + maxWait.toNanos();
        while (needed > 0 && used + needed > capacity) {
            long left = deadline - System.nanoTime();
            if (left <= 0) {
                return false;
            }
            try {
                TimeUnit.NANOSECONDS.timedWait(this, Math.max(left, TimeUnit.MILLISECONDS.toNanos(1)));
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        used += needed;
        return true;
    }

    private synchronized void release(long needed) {
        used -= needed;
        notifyAll();
    }
}
