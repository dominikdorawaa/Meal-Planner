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
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

@Slf4j
@Component
public class PdfRecipeSource {

    static final long MAX_PDF_BYTES = 10L * 1024 * 1024;
    static final int MAX_TEXT_PAGES = 20;
    static final int MAX_IMAGE_PAGES = RecipeImportService.MAX_IMAGES;
    static final float DPI = 150;
    static final int MAX_IMAGE_SIDE = 2000;
    static final String PDF_TOO_LARGE = "recipe-import.pdf-too-large";
    static final String PDF_UNREADABLE = "recipe-import.pdf-unreadable";

    private static final byte[] SIGNATURE = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final float POINTS_PER_INCH = 72;

    static boolean isPdf(byte[] content) {
        return content.length >= SIGNATURE.length
                && Arrays.equals(Arrays.copyOf(content, SIGNATURE.length), SIGNATURE);
    }

    ImportSource read(byte[] content, String sourceUrl) {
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
            String text = text(document, pages);
            if (text.length() >= RecipePage.MIN_TEXT_LENGTH) {
                return new ImportSource(text, List.of(), sourceUrl, null, true);
            }
            return new ImportSource(text, pageImages(document, pages), sourceUrl, null, true);
        } catch (IOException exception) {
            log.info("Could not read a recipe PDF: {}", exception.toString());
            throw new ImportSourceException(PDF_UNREADABLE, exception);
        }
    }

    private static String text(PDDocument document, int pages) throws IOException {
        PDFTextStripper stripper = new PDFTextStripper();
        stripper.setSortByPosition(true);
        stripper.setStartPage(1);
        stripper.setEndPage(Math.min(pages, MAX_TEXT_PAGES));
        String text = Arrays.stream(stripper.getText(document).split("\\R"))
                .map(line -> line.replaceAll("\\s+", " ").trim())
                .filter(line -> !line.isEmpty())
                .reduce((first, second) -> first + "\n" + second)
                .orElse("");
        return text.length() > RecipeImportService.MAX_TEXT_LENGTH
                ? text.substring(0, RecipeImportService.MAX_TEXT_LENGTH) : text;
    }

    private static List<ImportSource.Image> pageImages(PDDocument document, int pages) throws IOException {
        PDFRenderer renderer = new PDFRenderer(document);
        List<ImportSource.Image> images = new ArrayList<>();
        for (int page = 0; page < Math.min(pages, MAX_IMAGE_PAGES); page++) {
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
