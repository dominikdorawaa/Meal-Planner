package com.calendories.server.recipe;

import com.calendories.server.handler.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

@Component
public class UploadMemory {

    static final String BUSY = "error.uploads-busy";

    private static final int BYTES_PER_PERMIT = 1024;

    public interface Reservation extends AutoCloseable {

        @Override
        void close();
    }

    private final Semaphore permits;
    private final int capacity;
    private final Duration maxWait;

    public UploadMemory(@Value("${uploads.memory-limit:16MB}") DataSize limit,
                        @Value("${uploads.max-wait:10s}") Duration maxWait) {
        this.capacity = Math.toIntExact(limit.toKilobytes());
        this.permits = new Semaphore(capacity, true);
        this.maxWait = maxWait;
    }

    public Reservation reserve(List<MultipartFile> files) {
        long bytes = files == null ? 0 : files.stream().mapToLong(MultipartFile::getSize).sum();
        int needed = (int) Math.min(capacity, Math.ceilDiv(bytes, BYTES_PER_PERMIT));
        if (!acquire(needed)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, BUSY);
        }
        AtomicBoolean released = new AtomicBoolean();
        return () -> {
            if (released.compareAndSet(false, true)) {
                permits.release(needed);
            }
        };
    }

    private boolean acquire(int needed) {
        if (needed == 0) {
            return true;
        }
        try {
            return permits.tryAcquire(needed, maxWait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
