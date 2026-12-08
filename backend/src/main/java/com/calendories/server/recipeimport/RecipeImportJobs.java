package com.calendories.server.recipeimport;

import com.calendories.server.handler.ApiException;
import com.calendories.server.push.PushMessage;
import com.calendories.server.push.PushNotifier;
import com.calendories.server.recipe.Recipe;
import com.calendories.server.recipe.RecipeImageStorage;
import com.calendories.server.recipe.RecipeService;
import com.calendories.server.recipe.UploadMemory;
import com.calendories.server.user.UserService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.MessageSource;
import org.springframework.context.event.EventListener;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

@Slf4j
@Service
public class RecipeImportJobs {

    static final Duration EXPIRY = Duration.ofDays(7);
    static final Duration UNDO_WINDOW = Duration.ofHours(1);
    static final int MAX_PENDING = 3;
    static final int MAX_DOCUMENTS = 2;
    static final List<RecipeImportStatus> PENDING = List.of(RecipeImportStatus.QUEUED, RecipeImportStatus.READING,
            RecipeImportStatus.MATCHING, RecipeImportStatus.READY);
    static final String TOO_MANY_PENDING = "recipe-import.too-many-pending";
    static final String TIMED_OUT = "recipe-import.timed-out";
    static final String INTERRUPTED = "recipe-import.interrupted";
    static final String ALREADY_RESOLVED = "recipe-import.already-resolved";
    static final String NOT_FOUND = "error.not-found";
    static final String ONE_SOURCE = "recipe-import.one-source";
    static final String READY_NOTIFICATION = "recipe-import.ready-notification";
    static final int MAX_LABEL_LENGTH = 255;
    static final int MAX_NOTIFICATION_LENGTH = 200;
    private static final int PDF_SIGNATURE_LENGTH = 5;

    private static final TypeReference<List<ImportItem>> ITEMS = new TypeReference<>() {
    };

    private final UserService userService;
    private final RecipeImportQuota quota;
    private final RecipeImportService importer;
    private final RecipeImportRepository repository;
    private final RecipeImportAttemptRepository attempts;
    private final RecipeService recipeService;
    private final RecipeImageStorage storage;
    private final RecipeImportWorker worker;
    private final WebRecipeSource webSource;
    private final PdfRecipeSource pdfSource;
    private final PushNotifier notifier;
    private final UploadMemory uploadMemory;
    private final MessageSource messages;
    private final JsonMapper mapper;
    private final TransactionTemplate transactions;
    private final Semaphore documents = new Semaphore(MAX_DOCUMENTS, true);
    private final Duration timeBudget;
    private final Clock clock;
    private final Instant bootedAt;

    public RecipeImportJobs(UserService userService, RecipeImportQuota quota, RecipeImportService importer,
                            RecipeImportRepository repository, RecipeImportAttemptRepository attempts,
                            RecipeService recipeService, RecipeImageStorage storage, RecipeImportWorker worker,
                            WebRecipeSource webSource, PdfRecipeSource pdfSource, PushNotifier notifier,
                            UploadMemory uploadMemory,
                            MessageSource messages, JsonMapper mapper, PlatformTransactionManager transactionManager,
                            @Value("${recipe-import.time-budget:45s}") Duration timeBudget) {
        this.userService = userService;
        this.quota = quota;
        this.importer = importer;
        this.repository = repository;
        this.attempts = attempts;
        this.recipeService = recipeService;
        this.storage = storage;
        this.worker = worker;
        this.webSource = webSource;
        this.pdfSource = pdfSource;
        this.notifier = notifier;
        this.uploadMemory = uploadMemory;
        this.messages = messages;
        this.mapper = mapper;
        this.transactions = new TransactionTemplate(transactionManager);
        this.timeBudget = timeBudget;
        this.clock = Clock.systemUTC();
        this.bootedAt = clock.instant();
    }

    public RecipeImportView submit(List<MultipartFile> files, String text, String link, String email) {
        UUID userId = userService.requireUser(email).getId();
        checkFiles(files);
        checkLimits(userId, clock.instant());
        UploadMemory.Reservation memory = uploadMemory.reserve(files);
        try {
            return submit(source(files, text, link), userId, email, memory);
        } catch (RuntimeException exception) {
            memory.close();
            throw exception;
        }
    }

    private RecipeImportView submit(Source source, UUID userId, String email, UploadMemory.Reservation memory) {
        Locale language = LocaleContextHolder.getLocale();
        RecipeImport created = reserve(userId, language, source.label());
        try {
            worker.execute(() -> {
                try (memory) {
                    run(created.getId(), source.loader(), userId, email, language);
                }
            });
        } catch (RejectedExecutionException exception) {
            memory.close();
            fail(created.getId(), INTERRUPTED);
            return view(repository.findById(created.getId()).orElse(created));
        }
        return view(created);
    }

    interface SourceLoader {

        ImportSource load(Duration timeLeft);
    }

    private record Source(SourceLoader loader, String label) {
    }

    private static List<MultipartFile> uploaded(List<MultipartFile> files) {
        return files == null ? List.of() : files.stream().filter(file -> file != null && !file.isEmpty()).toList();
    }

    private static void checkFiles(List<MultipartFile> files) {
        List<MultipartFile> uploaded = uploaded(files);
        if (uploaded.stream().noneMatch(RecipeImportJobs::isPdf)) {
            RecipeImportService.checkPhotos(uploaded);
            return;
        }
        if (uploaded.size() > 1) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ONE_SOURCE);
        }
        if (uploaded.getFirst().getSize() > PdfRecipeSource.MAX_PDF_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, PdfRecipeSource.PDF_TOO_LARGE);
        }
    }

    private void checkLimits(UUID userId, Instant now) {
        if (repository.countByUserIdAndResolvedAtIsNullAndStatusInAndCreatedAtGreaterThan(userId, PENDING,
                now.minus(EXPIRY)) >= MAX_PENDING) {
            throw new ApiException(HttpStatus.CONFLICT, TOO_MANY_PENDING);
        }
        quota.check(userId);
    }

    private SourceLoader inTurn(SourceLoader loader) {
        return timeLeft -> {
            long deadline = System.nanoTime() + timeLeft.toNanos();
            if (!startDocument(timeLeft)) {
                throw new ImportSourceException(TIMED_OUT);
            }
            try {
                return loader.load(Duration.ofNanos(deadline - System.nanoTime()));
            } finally {
                documents.release();
            }
        };
    }

    private boolean startDocument(Duration timeLeft) {
        try {
            return documents.tryAcquire(timeLeft.toNanos(), TimeUnit.NANOSECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private Source source(List<MultipartFile> files, String text, String link) {
        List<MultipartFile> uploaded = uploaded(files);
        boolean hasText = text != null && !text.isBlank();
        boolean hasLink = link != null && !link.isBlank();
        List<MultipartFile> pdfs = uploaded.stream().filter(RecipeImportJobs::isPdf).toList();
        if (!pdfs.isEmpty()) {
            if (hasText || hasLink) {
                throw new ApiException(HttpStatus.BAD_REQUEST, ONE_SOURCE);
            }
            return pdf(pdfs.getFirst());
        }
        if (!hasLink) {
            ImportSource source = RecipeImportService.source(files, text);
            return new Source(timeLeft -> source, null);
        }
        if (!uploaded.isEmpty() || hasText) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ONE_SOURCE);
        }
        URI uri = RecipeLinks.parse(link)
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, RecipeLinks.LINK_INVALID));
        RecipeLinks.problem(uri, RecipeLinks.WEB_PORTS).ifPresent(problem -> {
            throw new ApiException(HttpStatus.BAD_REQUEST, problem);
        });
        if (RecipeLinks.needsScreenshot(uri)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, RecipeLinks.SCREENSHOT_NEEDED);
        }
        return new Source(inTurn(timeLeft -> webSource.read(uri, timeLeft)), RecipeLinks.label(uri));
    }

    private Source pdf(MultipartFile file) {
        byte[] content = content(file);
        return new Source(inTurn(timeLeft -> pdfSource.read(content, null, timeLeft)), fileLabel(file.getOriginalFilename()));
    }

    private static boolean isPdf(MultipartFile file) {
        try (InputStream content = file.getInputStream()) {
            return PdfRecipeSource.isPdf(content.readNBytes(PDF_SIGNATURE_LENGTH));
        } catch (IOException exception) {
            return false;
        }
    }

    private static byte[] content(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, RecipeImportService.SOURCE_MISSING);
        }
    }

    static String fileLabel(String fileName) {
        if (fileName == null || fileName.isBlank()) {
            return null;
        }
        String name = fileName.substring(Math.max(fileName.lastIndexOf('/'), fileName.lastIndexOf('\\')) + 1).trim();
        return name.length() > MAX_LABEL_LENGTH ? name.substring(0, MAX_LABEL_LENGTH) : name;
    }

    private synchronized RecipeImport reserve(UUID userId, Locale language, String sourceLabel) {
        Instant now = clock.instant();
        checkLimits(userId, now);
        RecipeImportAttempt attempt = quota.start(userId);
        RecipeImport recipeImport = new RecipeImport(userId, attempt.getId(), language.toLanguageTag(), now);
        recipeImport.setSourceLabel(sourceLabel);
        return repository.save(recipeImport);
    }

    void run(UUID id, SourceLoader source, UUID userId, String email, Locale language) {
        if (!advance(id, RecipeImportStatus.QUEUED, RecipeImportStatus.READING)) {
            return;
        }
        long deadline = System.nanoTime() + timeBudget.toNanos();
        ImportAttemptStatus outcome = ImportAttemptStatus.FAILED;
        String errorKey = RecipeImportService.FAILED;
        List<ImportedRecipe> recipes = null;
        try {
            ImportSource loaded = source.load(Duration.ofNanos(deadline - System.nanoTime()));
            recipes = importer.importWith(loaded, userId, email, deadline, language,
                    () -> advance(id, RecipeImportStatus.READING, RecipeImportStatus.MATCHING));
            outcome = ImportAttemptStatus.SUCCEEDED;
        } catch (ImportSourceException exception) {
            outcome = ImportAttemptStatus.SOURCE_FAILED;
            errorKey = exception.getMessageKey();
        } catch (ApiException exception) {
            errorKey = exception.getMessageKey();
        } catch (RecipeReaderException exception) {
            log.warn("Recipe import failed: {}", exception.reason(), exception);
            RecipeImportService.Failure failure = RecipeImportService.failure(exception.reason());
            outcome = failure.outcome();
            errorKey = failure.messageKey();
        } catch (RuntimeException exception) {
            log.error("Recipe import crashed", exception);
        }
        if (recipes != null && System.nanoTime() > deadline) {
            deletePhotos(recipes, userId);
            recipes = null;
            outcome = ImportAttemptStatus.FAILED;
            errorKey = TIMED_OUT;
        }
        if (!finish(id, recipes, errorKey) && recipes != null) {
            deletePhotos(recipes, userId);
            recipes = null;
            outcome = ImportAttemptStatus.FAILED;
        }
        finishAttempt(id, outcome);
        if (recipes != null) {
            notifyReady(id, recipes, userId, language);
        }
    }

    private void notifyReady(UUID id, List<ImportedRecipe> recipes, UUID userId, Locale language) {
        String names = recipes.stream().map(ImportedRecipe::name).filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        String body = names.length() > MAX_NOTIFICATION_LENGTH
                ? names.substring(0, MAX_NOTIFICATION_LENGTH) + "..." : names;
        notifier.send(userId, new PushMessage(messages.getMessage(READY_NOTIFICATION, null, language), body, id));
    }

    private boolean advance(UUID id, RecipeImportStatus from, RecipeImportStatus to) {
        return Boolean.TRUE.equals(transactions.execute(status -> repository.findLockedById(id)
                .filter(recipeImport -> recipeImport.getStatus() == from)
                .map(recipeImport -> {
                    recipeImport.setStatus(to);
                    if (to == RecipeImportStatus.READING) {
                        recipeImport.setStartedAt(clock.instant());
                    }
                    return true;
                })
                .orElse(false)));
    }

    private boolean finish(UUID id, List<ImportedRecipe> recipes, String errorKey) {
        return Boolean.TRUE.equals(transactions.execute(status -> repository.findLockedById(id)
                .filter(recipeImport -> recipeImport.getStatus().inProgress())
                .map(recipeImport -> {
                    recipeImport.setFinishedAt(clock.instant());
                    if (recipes == null) {
                        recipeImport.setStatus(RecipeImportStatus.FAILED);
                        recipeImport.setErrorKey(errorKey);
                    } else {
                        recipeImport.setStatus(RecipeImportStatus.READY);
                        recipeImport.setItems(write(recipes.stream()
                                .map(recipe -> new ImportItem(recipe, ImportItemState.PENDING)).toList()));
                    }
                    return true;
                })
                .orElse(false)));
    }

    private void fail(UUID id, String errorKey) {
        if (finish(id, null, errorKey)) {
            finishAttempt(id, ImportAttemptStatus.FAILED);
        }
    }

    private void finishAttempt(UUID id, ImportAttemptStatus outcome) {
        repository.findById(id).map(RecipeImport::getAttemptId).flatMap(attempts::findById)
                .filter(attempt -> attempt.getStatus() == ImportAttemptStatus.PENDING)
                .ifPresent(attempt -> quota.finish(attempt, outcome));
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverInterrupted() {
        repository.findByStatusInAndCreatedAtLessThan(RecipeImportStatus.IN_PROGRESS, bootedAt)
                .forEach(recipeImport -> fail(recipeImport.getId(), INTERRUPTED));
        attempts.findByStatusAndCreatedAtLessThan(ImportAttemptStatus.PENDING, bootedAt)
                .forEach(attempt -> quota.finish(attempt, ImportAttemptStatus.FAILED));
    }

    void expireStale() {
        repository.findByStatusInAndStartedAtLessThan(RecipeImportStatus.IN_PROGRESS, clock.instant().minus(timeBudget))
                .forEach(recipeImport -> fail(recipeImport.getId(), TIMED_OUT));
    }

    public RecipeImportsView list(String email) {
        UUID userId = userService.requireUser(email).getId();
        expireStale();
        List<RecipeImportView> imports = repository
                .findByUserIdAndResolvedAtIsNullAndCreatedAtGreaterThanOrderByCreatedAt(userId, clock.instant().minus(EXPIRY))
                .stream().map(this::view).toList();
        return new RecipeImportsView(imports, quota.status(userId));
    }

    public RecipeImportView get(UUID id, String email) {
        UUID userId = userService.requireUser(email).getId();
        expireStale();
        return view(repository.findByIdAndUserId(id, userId).orElseThrow(RecipeImportJobs::notFound));
    }

    @Transactional
    public Recipe save(UUID id, int index, Recipe recipe, String email) {
        RecipeImport recipeImport = locked(id, email);
        List<ImportItem> items = pendingItem(recipeImport, index);
        Recipe saved = recipeService.create(recipe, email);
        items.set(index, items.get(index).withState(ImportItemState.SAVED));
        update(recipeImport, items);
        return saved;
    }

    @Transactional
    public void dismiss(UUID id, int index, String email) {
        RecipeImport recipeImport = locked(id, email);
        List<ImportItem> items = pendingItem(recipeImport, index);
        items.set(index, items.get(index).withState(ImportItemState.DISMISSED));
        update(recipeImport, items);
    }

    @Transactional
    public void restore(UUID id, int index, String email) {
        RecipeImport recipeImport = locked(id, email);
        List<ImportItem> items = items(recipeImport);
        if (recipeImport.getStatus() != RecipeImportStatus.READY || index < 0 || index >= items.size()) {
            throw notFound();
        }
        if (items.get(index).state() != ImportItemState.DISMISSED) {
            throw new ApiException(HttpStatus.CONFLICT, ALREADY_RESOLVED);
        }
        items.set(index, items.get(index).withState(ImportItemState.PENDING));
        update(recipeImport, items);
    }

    @Transactional
    public void dismiss(UUID id, String email) {
        RecipeImport recipeImport = locked(id, email);
        if (recipeImport.getStatus() != RecipeImportStatus.FAILED) {
            throw new ApiException(HttpStatus.CONFLICT, ALREADY_RESOLVED);
        }
        recipeImport.setResolvedAt(clock.instant());
    }

    @Transactional
    public void restore(UUID id, String email) {
        RecipeImport recipeImport = locked(id, email);
        if (recipeImport.getStatus() != RecipeImportStatus.FAILED) {
            throw new ApiException(HttpStatus.CONFLICT, ALREADY_RESOLVED);
        }
        recipeImport.setResolvedAt(null);
    }

    @Scheduled(cron = "${recipe-import.cleanup-cron:0 15 3 * * *}", zone = "UTC")
    public void cleanUp() {
        Instant now = clock.instant();
        Instant expiredBefore = now.minus(EXPIRY);
        Instant resolvedBefore = now.minus(UNDO_WINDOW);
        for (RecipeImport candidate : repository.findFinishedWith(expiredBefore, resolvedBefore)) {
            List<ImportedRecipe> unsaved = transactions.execute(status -> repository.findLockedById(candidate.getId())
                    .filter(recipeImport -> finished(recipeImport, expiredBefore, resolvedBefore))
                    .map(recipeImport -> {
                        List<ImportedRecipe> photos = items(recipeImport).stream()
                                .filter(item -> item.state() != ImportItemState.SAVED)
                                .map(ImportItem::recipe)
                                .toList();
                        repository.delete(recipeImport);
                        return photos;
                    })
                    .orElse(List.of()));
            deletePhotos(unsaved, candidate.getUserId());
        }
    }

    private static boolean finished(RecipeImport recipeImport, Instant expiredBefore, Instant resolvedBefore) {
        return recipeImport.getCreatedAt().isBefore(expiredBefore)
                || recipeImport.getResolvedAt() != null && recipeImport.getResolvedAt().isBefore(resolvedBefore);
    }

    private RecipeImport locked(UUID id, String email) {
        UUID userId = userService.requireUser(email).getId();
        return repository.findLockedById(id)
                .filter(recipeImport -> recipeImport.getUserId().equals(userId))
                .orElseThrow(RecipeImportJobs::notFound);
    }

    private List<ImportItem> pendingItem(RecipeImport recipeImport, int index) {
        List<ImportItem> items = items(recipeImport);
        if (recipeImport.getStatus() != RecipeImportStatus.READY || index < 0 || index >= items.size()) {
            throw notFound();
        }
        if (items.get(index).state() != ImportItemState.PENDING) {
            throw new ApiException(HttpStatus.CONFLICT, ALREADY_RESOLVED);
        }
        return items;
    }

    private void update(RecipeImport recipeImport, List<ImportItem> items) {
        recipeImport.setItems(write(items));
        boolean resolved = items.stream().noneMatch(item -> item.state() == ImportItemState.PENDING);
        recipeImport.setResolvedAt(resolved ? clock.instant() : null);
    }

    private void deletePhotos(List<ImportedRecipe> recipes, UUID userId) {
        recipes.stream().map(ImportedRecipe::imageUrl).filter(Objects::nonNull).forEach(url -> {
            try {
                storage.delete(url, userId);
            } catch (RuntimeException exception) {
                log.warn("Could not delete an imported dish photo", exception);
            }
        });
    }

    private RecipeImportView view(RecipeImport recipeImport) {
        List<ImportItem> items = items(recipeImport);
        List<RecipeImportView.Item> pending = IntStream.range(0, items.size())
                .filter(index -> items.get(index).state() == ImportItemState.PENDING)
                .mapToObj(index -> new RecipeImportView.Item(index, items.get(index).recipe()))
                .toList();
        String error = recipeImport.getErrorKey() == null ? null
                : messages.getMessage(recipeImport.getErrorKey(), null, recipeImport.getErrorKey(),
                LocaleContextHolder.getLocale());
        return new RecipeImportView(recipeImport.getId(), recipeImport.getStatus(), pending, error,
                recipeImport.getCreatedAt(), recipeImport.getSourceLabel());
    }

    private List<ImportItem> items(RecipeImport recipeImport) {
        return recipeImport.getItems() == null ? new ArrayList<>()
                : new ArrayList<>(mapper.readValue(recipeImport.getItems(), ITEMS));
    }

    private String write(List<ImportItem> items) {
        return mapper.writeValueAsString(items);
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND);
    }
}
