package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

final class BenchmarkPhoto {

    static final int MAX_SIZE = 2000;
    static final float QUALITY = 0.85f;
    static final int ORIENTATION_TAG = 0x0112;

    private BenchmarkPhoto() {
    }

    static ImportSource.Image prepare(byte[] content, String fileName) {
        RecipeImageType type = RecipeImageType.detect(content)
                .orElseThrow(() -> new IllegalArgumentException("Unsupported image: " + fileName));
        if (type == RecipeImageType.WEBP) {
            return new ImportSource.Image(content, type);
        }
        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(content));
            if (image == null) {
                throw new IllegalArgumentException("Unreadable image: " + fileName);
            }
            int orientation = type == RecipeImageType.JPEG ? orientation(content) : 1;
            return new ImportSource.Image(jpeg(resize(image, orientation)), RecipeImageType.JPEG);
        } catch (IOException exception) {
            throw new IllegalArgumentException("Unreadable image: " + fileName, exception);
        }
    }

    static BufferedImage resize(BufferedImage image, int orientation) {
        int width = image.getWidth();
        int height = image.getHeight();
        boolean swapped = orientation >= 5 && orientation <= 8;
        int orientedWidth = swapped ? height : width;
        int orientedHeight = swapped ? width : height;
        double scale = Math.min(1, (double) MAX_SIZE / Math.max(orientedWidth, orientedHeight));
        int targetWidth = Math.max(1, (int) Math.round(orientedWidth * scale));
        int targetHeight = Math.max(1, (int) Math.round(orientedHeight * scale));
        AffineTransform transform = AffineTransform.getScaleInstance(
                (double) targetWidth / orientedWidth, (double) targetHeight / orientedHeight);
        transform.concatenate(orientationTransform(orientation, width, height));
        BufferedImage target = new BufferedImage(targetWidth, targetHeight, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = target.createGraphics();
        try {
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, targetWidth, targetHeight);
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(image, transform, null);
        } finally {
            graphics.dispose();
        }
        return target;
    }

    static AffineTransform orientationTransform(int orientation, int width, int height) {
        return switch (orientation) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, width, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, width, height);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, height);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, height, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, height, width);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, width);
            default -> new AffineTransform();
        };
    }

    static int orientation(byte[] jpeg) {
        try {
            int position = 2;
            while (position + 4 <= jpeg.length && (jpeg[position] & 0xFF) == 0xFF) {
                int marker = jpeg[position + 1] & 0xFF;
                int length = unsigned(jpeg, position + 2, true);
                if (marker == 0xE1 && new String(jpeg, position + 4, 6, StandardCharsets.US_ASCII).equals("Exif\0\0")) {
                    return exifOrientation(jpeg, position + 10);
                }
                if (marker == 0xDA) {
                    return 1;
                }
                position += 2 + length;
            }
            return 1;
        } catch (IndexOutOfBoundsException exception) {
            return 1;
        }
    }

    private static int exifOrientation(byte[] jpeg, int tiff) {
        boolean bigEndian = jpeg[tiff] == 'M';
        int directory = tiff + (int) unsignedInt(jpeg, tiff + 4, bigEndian);
        int entries = unsigned(jpeg, directory, bigEndian);
        for (int index = 0; index < entries; index++) {
            int entry = directory + 2 + index * 12;
            if (unsigned(jpeg, entry, bigEndian) == ORIENTATION_TAG) {
                int value = unsigned(jpeg, entry + 8, bigEndian);
                return value >= 1 && value <= 8 ? value : 1;
            }
        }
        return 1;
    }

    private static int unsigned(byte[] bytes, int offset, boolean bigEndian) {
        int first = bytes[offset] & 0xFF;
        int second = bytes[offset + 1] & 0xFF;
        return bigEndian ? first << 8 | second : second << 8 | first;
    }

    private static long unsignedInt(byte[] bytes, int offset, boolean bigEndian) {
        long high = unsigned(bytes, bigEndian ? offset : offset + 2, bigEndian);
        long low = unsigned(bytes, bigEndian ? offset + 2 : offset, bigEndian);
        return high << 16 | low;
    }

    static byte[] jpeg(BufferedImage image) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ImageOutputStream stream = ImageIO.createImageOutputStream(output)) {
            writer.setOutput(stream);
            ImageWriteParam parameters = writer.getDefaultWriteParam();
            parameters.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            parameters.setCompressionQuality(QUALITY);
            writer.write(null, new IIOImage(image, null, null), parameters);
        } finally {
            writer.dispose();
        }
        return output.toByteArray();
    }
}
