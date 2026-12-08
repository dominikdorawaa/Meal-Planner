package com.calendories.server.filter;

import com.calendories.server.handler.ApiException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;
import org.springframework.web.servlet.LocaleResolver;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.util.Locale;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

@Component
public class RequestSizeFilter extends OncePerRequestFilter {

    static final int MAX_BYTES = 256 * 1024;
    static final int SMALL_BYTES = 16 * 1024;
    static final int MAX_LARGE_REQUESTS = 4;
    static final int MAX_ADMITTED_REQUESTS = 20;
    static final String TOO_LARGE = "error.request-too-large";
    static final String BUSY = "error.busy";

    private static final int BUFFER_SIZE = 8192;

    private final Semaphore admittedSignedIn = new Semaphore(MAX_ADMITTED_REQUESTS);
    private final Semaphore admittedAnonymous = new Semaphore(MAX_ADMITTED_REQUESTS);
    private final Semaphore processed = new Semaphore(MAX_LARGE_REQUESTS, true);
    private final LocaleResolver localeResolver;
    private final HandlerExceptionResolver exceptionResolver;
    private final Duration maxWait;

    public RequestSizeFilter(LocaleResolver localeResolver,
                             @Qualifier("handlerExceptionResolver") HandlerExceptionResolver exceptionResolver,
                             @Value("${requests.max-wait:5s}") Duration maxWait) {
        this.localeResolver = localeResolver;
        this.exceptionResolver = exceptionResolver;
        this.maxWait = maxWait;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String contentType = request.getContentType();
        return contentType != null
                && contentType.toLowerCase(Locale.ROOT).startsWith(MediaType.MULTIPART_FORM_DATA_VALUE);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        boolean unknownSize = request.getHeader("Transfer-Encoding") != null;
        if (!unknownSize && request.getContentLengthLong() <= SMALL_BYTES) {
            filterChain.doFilter(request, response);
            return;
        }
        boolean anonymous = request.getUserPrincipal() == null;
        int limit = anonymous ? SMALL_BYTES : MAX_BYTES;
        Semaphore admitted = anonymous ? admittedAnonymous : admittedSignedIn;
        if (request.getContentLengthLong() > limit) {
            reject(request, response, HttpStatus.CONTENT_TOO_LARGE, TOO_LARGE);
            return;
        }
        if (!admitted.tryAcquire()) {
            reject(request, response, HttpStatus.SERVICE_UNAVAILABLE, BUSY);
            return;
        }
        try {
            handleLarge(request, response, filterChain, limit);
        } finally {
            admitted.release();
        }
    }

    private void handleLarge(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain,
                             int limit) throws ServletException, IOException {
        byte[] body = read(request.getInputStream(), limit);
        if (body == null) {
            reject(request, response, HttpStatus.REQUEST_TIMEOUT, BUSY);
            return;
        }
        if (body.length > limit) {
            reject(request, response, HttpStatus.CONTENT_TOO_LARGE, TOO_LARGE);
            return;
        }
        if (body.length <= SMALL_BYTES) {
            filterChain.doFilter(new BufferedRequest(request, body), response);
            return;
        }
        if (!startProcessing()) {
            reject(request, response, HttpStatus.SERVICE_UNAVAILABLE, BUSY);
            return;
        }
        try {
            filterChain.doFilter(new BufferedRequest(request, body), response);
        } finally {
            processed.release();
        }
    }

    private byte[] read(InputStream input, int limit) throws IOException {
        long deadline = System.nanoTime() + maxWait.toNanos();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        byte[] buffer = new byte[BUFFER_SIZE];
        int read;
        while (body.size() <= limit && (read = input.read(buffer)) != -1) {
            if (System.nanoTime() > deadline) {
                return null;
            }
            body.write(buffer, 0, read);
        }
        return body.toByteArray();
    }

    private boolean startProcessing() {
        try {
            return processed.tryAcquire(maxWait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private void reject(HttpServletRequest request, HttpServletResponse response, HttpStatus status, String messageKey) {
        LocaleContextHolder.setLocale(localeResolver.resolveLocale(request));
        exceptionResolver.resolveException(request, response, null, new ApiException(status, messageKey));
    }

    private static final class BufferedRequest extends HttpServletRequestWrapper {

        private final ServletInputStream body;

        BufferedRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = new BufferedBody(body);
        }

        @Override
        public ServletInputStream getInputStream() {
            return body;
        }
    }

    private static final class BufferedBody extends ServletInputStream {

        private final ByteArrayInputStream content;

        BufferedBody(byte[] content) {
            this.content = new ByteArrayInputStream(content);
        }

        @Override
        public int read() {
            return content.read();
        }

        @Override
        public int read(byte[] buffer, int offset, int length) {
            return content.read(buffer, offset, length);
        }

        @Override
        public boolean isFinished() {
            return content.available() == 0;
        }

        @Override
        public boolean isReady() {
            return true;
        }

        @Override
        public void setReadListener(ReadListener listener) {
            throw new UnsupportedOperationException();
        }
    }
}
