package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

import java.util.Base64;
import java.util.Map;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;

class ImageDataUrlTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 3071, 3072, 3073, 100_000})
    void writesTheWholeImageAsADataUrl(int size) {
        byte[] content = new byte[size];
        new Random(size).nextBytes(content);

        byte[] json = MAPPER.writeValueAsBytes(
                Map.of("url", new ImageDataUrl(new ImportSource.Image(content, RecipeImageType.JPEG))));

        String url = MAPPER.readTree(json).get("url").asString();
        assertThat(url).startsWith("data:image/jpeg;base64,");
        assertThat(Base64.getDecoder().decode(url.substring(url.indexOf(',') + 1))).isEqualTo(content);
    }
}
