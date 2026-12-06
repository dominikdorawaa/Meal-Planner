package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PdfRecipeSourceTest {

    private static final String LINK = "https://example.com/pancakes.pdf";
    private static final Duration TIME = Duration.ofSeconds(30);
    private static final String PANCAKES = """
            Pancakes for four people
            Ingredients: 500 ml milk, 2 eggs, 250 g wheat flour, a pinch of salt and 2 tbsp of oil.
            Method: whisk the milk with the eggs, add the flour and the salt and leave the batter for ten minutes.
            Fry thin pancakes on a hot pan greased with a little oil.""";

    private final PdfRecipeSource source = new PdfRecipeSource();

    private static String failure(Runnable call) {
        try {
            call.run();
        } catch (ImportSourceException exception) {
            return exception.getMessageKey();
        }
        throw new AssertionError("Expected the PDF to be rejected");
    }

    @Test
    void readsTheTextOfEveryPage() {
        byte[] pdf = TestPdfs.withText(List.of(PANCAKES, "Serve with jam."));

        ImportSource imported = source.read(pdf, LINK, TIME);

        assertThat(imported.text()).startsWith("Pancakes for four people\nIngredients: 500 ml milk")
                .endsWith("Serve with jam.");
        assertThat(imported.images()).isEmpty();
        assertThat(imported.sourceUrl()).isEqualTo(LINK);
        assertThat(imported.photo()).isNull();
        assertThat(imported.documentPages()).isTrue();
    }

    @Test
    void readsTextOnlyFromTheFirstPagesAndCutsItToTheLimit() {
        List<String> pages = IntStream.rangeClosed(1, 25)
                .mapToObj(page -> "Page " + page + " " + "flour and milk ".repeat(170))
                .toList();

        String text = source.read(TestPdfs.withText(pages), null, TIME).text();

        assertThat(text).hasSizeLessThanOrEqualTo(RecipeImportService.MAX_TEXT_LENGTH).contains("Page 1 ");
        List<String> shortPages = IntStream.rangeClosed(1, 25).mapToObj(page -> "Page " + page).toList();
        String shortText = source.read(TestPdfs.withText(shortPages.stream()
                .map(page -> page + " " + "x".repeat(20)).toList()), null, TIME).text();
        assertThat(shortText).contains("Page " + PdfRecipeSource.MAX_TEXT_PAGES + " ")
                .doesNotContain("Page " + (PdfRecipeSource.MAX_TEXT_PAGES + 1) + " ");
    }

    @Test
    void sendsScannedPagesAsImages() throws IOException {
        ImportSource imported = source.read(TestPdfs.scanned(7, PDRectangle.A4), null, TIME);

        assertThat(imported.images()).hasSize(PdfRecipeSource.MAX_IMAGE_PAGES);
        assertThat(imported.images()).allSatisfy(image -> {
            assertThat(image.type()).isEqualTo(RecipeImageType.JPEG);
            assertThat(RecipeImageType.detect(image.content())).contains(RecipeImageType.JPEG);
        });
        BufferedImage first = ImageIO.read(new ByteArrayInputStream(imported.images().getFirst().content()));
        assertThat(first.getHeight()).isBetween((int) Math.floor(PDRectangle.A4.getHeight() * PdfRecipeSource.DPI / 72),
                (int) Math.ceil(PDRectangle.A4.getHeight() * PdfRecipeSource.DPI / 72));
        assertThat(imported.documentPages()).isTrue();
    }

    @Test
    void shrinksHugePagesBeforeSendingThem() throws IOException {
        ImportSource imported = source.read(TestPdfs.scanned(1, new PDRectangle(5000, 3000)), null, TIME);

        BufferedImage page = ImageIO.read(new ByteArrayInputStream(imported.images().getFirst().content()));
        assertThat(Math.max(page.getWidth(), page.getHeight())).isLessThanOrEqualTo(PdfRecipeSource.MAX_IMAGE_SIDE);
    }

    @Test
    void stopsReadingWhenTheImportRunsOutOfTime() {
        byte[] text = TestPdfs.withText(List.of(PANCAKES));
        byte[] scan = TestPdfs.scanned(2, PDRectangle.A4);

        assertThat(failure(() -> source.read(text, null, Duration.ZERO))).isEqualTo(RecipeImportJobs.TIMED_OUT);
        assertThat(failure(() -> source.read(scan, null, Duration.ZERO))).isEqualTo(RecipeImportJobs.TIMED_OUT);
    }

    @Test
    void readsScansOfLargePhotosWithoutDecodingThemInFull() throws IOException {
        ImportSource imported = source.read(TestPdfs.photographed(6000, 8000), null, TIME);

        assertThat(imported.images()).hasSize(1);
        BufferedImage page = ImageIO.read(new ByteArrayInputStream(imported.images().getFirst().content()));
        assertThat(Math.max(page.getWidth(), page.getHeight())).isLessThanOrEqualTo(PdfRecipeSource.MAX_IMAGE_SIDE);
    }

    @Test
    void keepsTextUpToTheLimitWhenTheWriterIsFull() {
        PdfRecipeSource.LimitedText output = new PdfRecipeSource.LimitedText(5, Long.MAX_VALUE);

        assertThatThrownBy(() -> output.write("flour".toCharArray(), 0, 5)).isInstanceOf(IOException.class);
        output.flush();
        output.close();
        assertThat(output.text()).isEqualTo("flour");
    }

    @Test
    void rejectsFilesOverTheSizeLimit() {
        byte[] pdf = new byte[(int) PdfRecipeSource.MAX_PDF_BYTES + 1];
        System.arraycopy("%PDF-".getBytes(StandardCharsets.US_ASCII), 0, pdf, 0, 5);

        assertThat(failure(() -> source.read(pdf, null, TIME))).isEqualTo(PdfRecipeSource.PDF_TOO_LARGE);
    }

    @Test
    void rejectsFilesThatCannotBeRead() {
        assertThat(failure(() -> source.read("<html></html>".getBytes(StandardCharsets.UTF_8), null, TIME)))
                .isEqualTo(PdfRecipeSource.PDF_UNREADABLE);
        assertThat(failure(() -> source.read("%PDF-1.7 broken".getBytes(StandardCharsets.US_ASCII), null, TIME)))
                .isEqualTo(PdfRecipeSource.PDF_UNREADABLE);
        assertThat(failure(() -> source.read(TestPdfs.locked(), null, TIME))).isEqualTo(PdfRecipeSource.PDF_UNREADABLE);
        assertThat(failure(() -> source.read(TestPdfs.empty(), null, TIME))).isEqualTo(PdfRecipeSource.PDF_UNREADABLE);
    }

    @Test
    void recognisesPdfFilesByTheirFirstBytes() {
        assertThat(PdfRecipeSource.isPdf("%PDF-1.4".getBytes(StandardCharsets.US_ASCII))).isTrue();
        assertThat(PdfRecipeSource.isPdf("%PDF".getBytes(StandardCharsets.US_ASCII))).isFalse();
        assertThat(PdfRecipeSource.isPdf(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0, 0})).isFalse();
    }
}
