package com.calendories.server.recipeimport;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BenchmarkCaseTest {

    @TempDir
    Path directory;

    @Test
    void readsEveryCaseFolderInNameOrder() throws IOException {
        Path notes = Files.createDirectories(directory.resolve("2-notes"));
        Files.writeString(notes.resolve("b.md"), "Usmaż na maśle.");
        Files.writeString(notes.resolve("a.txt"), " 2 jajka \n");
        Files.writeString(notes.resolve("expected.json"), "{\"recipes\": []}");
        Files.writeString(notes.resolve("other.json"), "ignored");
        Path photos = Files.createDirectories(directory.resolve("1-photos"));
        Files.write(photos.resolve("2.JPG"), BenchmarkPhotoTest.jpeg(20, 10));
        Files.write(photos.resolve("1.png"), BenchmarkPhotoTest.png(10, 20));
        Files.writeString(photos.resolve("readme.pdf"), "ignored");
        Files.createDirectories(directory.resolve("3-empty"));
        Files.writeString(directory.resolve("loose.txt"), "ignored");

        List<BenchmarkCase> cases = BenchmarkCase.load(directory);

        assertThat(cases).extracting(BenchmarkCase::name).containsExactly("1-photos", "2-notes");
        assertThat(cases.get(0).source().text()).isNull();
        assertThat(cases.get(0).source().images()).hasSize(2);
        assertThat(cases.get(1).source().text()).isEqualTo("2 jajka\n\nUsmaż na maśle.");
        assertThat(cases.get(1).source().images()).isEmpty();
        assertThat(cases.get(0).expectation()).isNull();
        assertThat(cases.get(1).expectation().recipes()).isEmpty();
    }

    @Test
    void rejectsMissingOrEmptyCasesDirectory() throws IOException {
        assertThatThrownBy(() -> BenchmarkCase.load(directory.resolve("missing")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("does not exist");
        Files.createDirectories(directory.resolve("empty"));
        assertThatThrownBy(() -> BenchmarkCase.load(directory))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("No cases");
    }
}
