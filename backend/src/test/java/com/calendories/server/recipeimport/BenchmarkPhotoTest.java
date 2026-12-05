package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.geom.Point2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BenchmarkPhotoTest {

    static byte[] png(int width, int height) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "png", output);
        return output.toByteArray();
    }

    static byte[] jpeg(int width, int height) throws IOException {
        return BenchmarkPhoto.jpeg(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB));
    }

    static byte[] withExif(byte[] jpeg, boolean bigEndian, int orientation) {
        byte[] tiff = bigEndian
                ? new byte[]{'M', 'M', 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, (byte) orientation, 0, 0,
                0, 0, 0, 0}
                : new byte[]{'I', 'I', 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, (byte) orientation, 0, 0, 0,
                0, 0, 0, 0};
        byte[] header = "Exif\0\0".getBytes(StandardCharsets.US_ASCII);
        int length = 2 + header.length + tiff.length;
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        output.write(jpeg, 0, 2);
        output.write(0xFF);
        output.write(0xE1);
        output.write(length >> 8);
        output.write(length & 0xFF);
        output.writeBytes(header);
        output.writeBytes(tiff);
        output.write(jpeg, 2, jpeg.length - 2);
        return output.toByteArray();
    }

    private static BufferedImage read(ImportSource.Image image) throws IOException {
        return ImageIO.read(new ByteArrayInputStream(image.content()));
    }

    @Test
    void shrinksLargePhotoToJpegLikeTheApp() throws IOException {
        ImportSource.Image image = BenchmarkPhoto.prepare(png(4000, 2000), "large.png");

        assertThat(image.type()).isEqualTo(RecipeImageType.JPEG);
        BufferedImage result = read(image);
        assertThat(result.getWidth()).isEqualTo(2000);
        assertThat(result.getHeight()).isEqualTo(1000);
    }

    @Test
    void keepsSmallPhotoSize() throws IOException {
        BufferedImage result = read(BenchmarkPhoto.prepare(jpeg(300, 200), "small.jpg"));

        assertThat(result.getWidth()).isEqualTo(300);
        assertThat(result.getHeight()).isEqualTo(200);
    }

    @Test
    void rotatesPhotoByExifOrientation() throws IOException {
        BufferedImage bigEndian = read(BenchmarkPhoto.prepare(withExif(jpeg(80, 40), true, 6), "rotated.jpg"));
        BufferedImage littleEndian = read(BenchmarkPhoto.prepare(withExif(jpeg(80, 40), false, 8), "rotated.jpg"));

        assertThat(bigEndian.getWidth()).isEqualTo(40);
        assertThat(bigEndian.getHeight()).isEqualTo(80);
        assertThat(littleEndian.getWidth()).isEqualTo(40);
        assertThat(littleEndian.getHeight()).isEqualTo(80);
    }

    @Test
    void readsOrientationOnlyFromValidExif() throws IOException {
        byte[] plain = jpeg(10, 10);

        assertThat(BenchmarkPhoto.orientation(plain)).isEqualTo(1);
        assertThat(BenchmarkPhoto.orientation(withExif(plain, true, 3))).isEqualTo(3);
        assertThat(BenchmarkPhoto.orientation(withExif(plain, false, 9))).isEqualTo(1);
        assertThat(BenchmarkPhoto.orientation(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE1, 0, 40, 'E'}))
                .isEqualTo(1);
        assertThat(BenchmarkPhoto.orientation(new byte[]{(byte) 0xFF, (byte) 0xD8, 1, 2, 3, 4})).isEqualTo(1);
    }

    @Test
    void ignoresExifWithoutOrientation() {
        byte[] jpeg = withExif(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xDA, 0, 2}, true, 6);
        jpeg[22] = 0x01;
        jpeg[23] = 0x01;

        assertThat(BenchmarkPhoto.orientation(jpeg)).isEqualTo(1);
    }

    @Test
    void mapsEveryOrientationInsideTheTurnedImage() {
        int width = 4;
        int height = 2;
        Point2D[] expected = {
                new Point2D.Double(0, 0), new Point2D.Double(0, 0), new Point2D.Double(4, 0), new Point2D.Double(4, 2),
                new Point2D.Double(0, 2), new Point2D.Double(0, 0), new Point2D.Double(2, 0), new Point2D.Double(2, 4),
                new Point2D.Double(0, 4)};
        for (int orientation = 1; orientation <= 8; orientation++) {
            Point2D corner = BenchmarkPhoto.orientationTransform(orientation, width, height)
                    .transform(new Point2D.Double(0, 0), null);
            assertThat(corner).as("orientation %d", orientation).isEqualTo(expected[orientation]);
        }
    }

    @Test
    void movesTopLeftPixelToTopRightWhenRotatingClockwise() {
        BufferedImage image = new BufferedImage(4, 2, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.RED.getRGB());

        BufferedImage result = BenchmarkPhoto.resize(image, 6);

        assertThat(result.getWidth()).isEqualTo(2);
        assertThat(result.getHeight()).isEqualTo(4);
        assertThat(new Color(result.getRGB(1, 0)).getRed()).isGreaterThan(100);
    }

    @Test
    void sendsWebpUnchanged() {
        byte[] webp = "RIFF0000WEBPVP8 ".getBytes(StandardCharsets.US_ASCII);

        ImportSource.Image image = BenchmarkPhoto.prepare(webp, "photo.webp");

        assertThat(image.type()).isEqualTo(RecipeImageType.WEBP);
        assertThat(image.content()).isEqualTo(webp);
    }

    @Test
    void rejectsUnknownAndBrokenImages() {
        assertThatThrownBy(() -> BenchmarkPhoto.prepare(new byte[]{1, 2, 3}, "notes.jpg"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("notes.jpg");
        byte[] brokenPng = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 1, 2, 3};
        assertThatThrownBy(() -> BenchmarkPhoto.prepare(brokenPng, "broken.png"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("broken.png");
        byte[] brokenJpeg = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0};
        assertThatThrownBy(() -> BenchmarkPhoto.prepare(brokenJpeg, "broken.jpg"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("broken.jpg");
    }
}
