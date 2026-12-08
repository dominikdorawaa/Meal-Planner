package com.calendories.server.recipeimport;

import tools.jackson.core.JsonGenerator;
import tools.jackson.databind.SerializationContext;
import tools.jackson.databind.ValueSerializer;
import tools.jackson.databind.annotation.JsonSerialize;

import java.io.IOException;
import java.io.Reader;
import java.io.StringReader;
import java.util.Arrays;
import java.util.Base64;

@JsonSerialize(using = ImageDataUrl.Serializer.class)
record ImageDataUrl(ImportSource.Image image) {

    private static final int CHUNK_BYTES = 3 * 1024;

    static final class Serializer extends ValueSerializer<ImageDataUrl> {

        @Override
        public void serialize(ImageDataUrl url, JsonGenerator generator, SerializationContext context) {
            ImportSource.Image image = url.image();
            generator.writeString(new Base64Reader("data:" + image.type().contentType() + ";base64,", image.content()), -1);
        }
    }

    private static final class Base64Reader extends Reader {

        private final byte[] content;
        private StringReader chunk;
        private int position;

        Base64Reader(String prefix, byte[] content) {
            this.content = content;
            this.chunk = new StringReader(prefix);
        }

        @Override
        public int read(char[] buffer, int offset, int length) throws IOException {
            int read = chunk.read(buffer, offset, length);
            if (read != -1 || position == content.length) {
                return read;
            }
            int end = Math.min(content.length, position + CHUNK_BYTES);
            chunk = new StringReader(Base64.getEncoder().encodeToString(Arrays.copyOfRange(content, position, end)));
            position = end;
            return chunk.read(buffer, offset, length);
        }

        @Override
        public void close() {
            chunk.close();
        }
    }
}
