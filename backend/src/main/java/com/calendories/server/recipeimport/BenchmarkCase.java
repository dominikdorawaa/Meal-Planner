package com.calendories.server.recipeimport;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Stream;

record BenchmarkCase(String name, ImportSource source, BenchmarkExpectation expectation) {

    static final Set<String> TEXT_EXTENSIONS = Set.of("txt", "md");
    static final Set<String> IMAGE_EXTENSIONS = Set.of("jpg", "jpeg", "png", "webp");
    static final String EXPECTATION_FILE = "expected.json";

    static List<BenchmarkCase> load(Path directory) {
        if (!Files.isDirectory(directory)) {
            throw new IllegalArgumentException("Cases directory does not exist: " + directory);
        }
        List<BenchmarkCase> cases = new ArrayList<>();
        for (Path caseDirectory : sorted(directory)) {
            if (Files.isDirectory(caseDirectory)) {
                read(caseDirectory).ifPresent(cases::add);
            }
        }
        if (cases.isEmpty()) {
            throw new IllegalArgumentException("No cases with text or images in " + directory);
        }
        return cases;
    }

    private static Optional<BenchmarkCase> read(Path caseDirectory) {
        List<String> texts = new ArrayList<>();
        List<ImportSource.Image> images = new ArrayList<>();
        BenchmarkExpectation expectation = null;
        for (Path file : sorted(caseDirectory)) {
            String extension = extension(file);
            try {
                if (file.getFileName().toString().equals(EXPECTATION_FILE)) {
                    expectation = BenchmarkExpectation.parse(Files.readString(file));
                } else if (TEXT_EXTENSIONS.contains(extension)) {
                    texts.add(Files.readString(file).strip());
                } else if (IMAGE_EXTENSIONS.contains(extension)) {
                    images.add(BenchmarkPhoto.prepare(Files.readAllBytes(file), file.getFileName().toString()));
                }
            } catch (IOException exception) {
                throw new UncheckedIOException(exception);
            }
        }
        if (texts.isEmpty() && images.isEmpty()) {
            return Optional.empty();
        }
        String text = String.join("\n\n", texts);
        return Optional.of(new BenchmarkCase(caseDirectory.getFileName().toString(),
                new ImportSource(text.isEmpty() ? null : text, images), expectation));
    }

    private static List<Path> sorted(Path directory) {
        try (Stream<Path> files = Files.list(directory)) {
            return files.sorted().toList();
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    private static String extension(Path file) {
        String name = file.getFileName().toString();
        int dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }
}
