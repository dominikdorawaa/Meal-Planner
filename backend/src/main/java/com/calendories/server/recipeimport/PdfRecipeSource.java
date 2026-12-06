package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Component
public class PdfRecipeSource {

    static final long MAX_PDF_BYTES = 10L * 1024 * 1024;
    static final int MAX_TEXT_PAGES = 20;
    static final int MAX_IMAGE_PAGES = RecipeImportService.MAX_IMAGES;
    static final float DPI = 150;
    static final int MAX_IMAGE_SIDE = 2000;
    static final int MAX_RAW_TEXT_LENGTH = 2 * RecipeImportService.MAX_TEXT_LENGTH;
    static final String PDF_TOO_LARGE = "recipe-import.pdf-too-large";
    static final String PDF_UNREADABLE = "recipe-import.pdf-unreadable";

    private static final byte[] SIGNATURE = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final float POINTS_PER_INCH = 72;

    static boolean isPdf(byte[] content) {
        return content.length >= SIGNATURE.length
                && Arrays.equals(Arrays.copyOf(content, SIGNATURE.length), SIGNATURE);
    }

    ImportSource read(byte[] content, String sourceUrl, Duration timeLeft) {
        long deadline = System.nanoTime() + timeLeft.toNanos();
        if (content.length > MAX_PDF_BYTES) {
            throw new ImportSourceException(PDF_TOO_LARGE);
        }
        if (!isPdf(content)) {
            throw new ImportSourceException(PDF_UNREADABLE);
        }
        try (PDDocument document = Loader.loadPDF(content, "", null, null, IOUtils.createTempFileOnlyStreamCache())) {
            int pages = document.getNumberOfPages();
            if (pages == 0) {
                throw new ImportSourceException(PDF_UNREADABLE);
            }
            String text = text(document, pages, deadline);
            if (text.length() >= RecipePage.MIN_TEXT_LENGTH) {
                return new ImportSource(text, List.of(), sourceUrl, null, true);
            }
            return new ImportSource(text, pageImages(document, pages, deadline), sourceUrl, null, true);
        } catch (OutOfTime exception) {
            throw new ImportSourceException(RecipeImportJobs.TIMED_OUT, exception);
        } catch (IOException exception) {
            log.info("Could not read a recipe PDF: {}", exception.toString());
            throw new ImportSourceException(PDF_UNREADABLE, exception);
        }
    }

    static final class OutOfTime extends IOException {

        OutOfTime() {
            super("The recipe import ran out of time", null);
        }
    }

    private static final class TextFull extends IOException {

        TextFull() {
            super("The recipe text reached its limit", null);
        }
    }

    static final class LimitedText extends Writer {

        private final StringBuilder text = new StringBuilder();
        private final int limit;
        private final long deadline;

        LimitedText(int limit, long deadline) {
            this.limit = limit;
            this.deadline = deadline;
        }

        @Override
        public void write(char[] buffer, int offset, int length) throws IOException {
            checkTime(deadline);
            int room = limit - text.length();
            text.append(buffer, offset, Math.min(length, room));
            if (length >= room) {
                throw new TextFull();
            }
        }

        @Override
        public void flush() {
        }

        @Override
        public void close() {
        }

        String text() {
            return text.toString();
        }
    }

    private static void checkTime(long deadline) throws OutOfTime {
        if (System.nanoTime() > deadline) {
            throw new OutOfTime();
        }
    }

    private static String text(PDDocument document, int pages, long deadline) throws IOException {
        PDFTextStripper stripper = new PDFTextStripper();
        stripper.setSortByPosition(true);
        stripper.setStartPage(1);
        stripper.setEndPage(Math.min(pages, MAX_TEXT_PAGES));
        LimitedText output = new LimitedText(MAX_RAW_TEXT_LENGTH, deadline);
        try {
            stripper.writeText(document, output);
        } catch (TextFull full) {
            log.debug("Stopped reading a recipe PDF at the text limit");
        }
        String text = Arrays.stream(output.text().split("\\R"))
                .map(line -> line.replaceAll("\\s+", " ").trim())
                .filter(line -> !line.isEmpty())
                .collect(Collectors.joining("\n"));
        return text.length() > RecipeImportService.MAX_TEXT_LENGTH
                ? text.substring(0, RecipeImportService.MAX_TEXT_LENGTH) : text;
    }

    private static List<ImportSource.Image> pageImages(PDDocument document, int pages, long deadline)
            throws IOException {
        PDFRenderer renderer = new PDFRenderer(document);
        renderer.setSubsamplingAllowed(true);
        List<ImportSource.Image> images = new ArrayList<>();
        for (int page = 0; page < Math.min(pages, MAX_IMAGE_PAGES); page++) {
            checkTime(deadline);
            PDRectangle box = document.getPage(page).getCropBox();
            float longerSide = Math.max(box.getWidth(), box.getHeight());
            float scale = Math.min(DPI / POINTS_PER_INCH, longerSide > 0 ? MAX_IMAGE_SIDE / longerSide : 1);
            BufferedImage image = renderer.renderImage(page, scale, ImageType.RGB);
            ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
            ImageIO.write(image, "jpg", jpeg);
            images.add(new ImportSource.Image(jpeg.toByteArray(), RecipeImageType.JPEG));
        }
        return images;
    }
}
