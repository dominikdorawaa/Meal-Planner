package com.calendories.server.recipeimport;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.net.URI;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

class RecipeLinksTest {

    @Test
    void parsesLinksWithSpacesAndPolishLetters() {
        Optional<URI> parsed = RecipeLinks.parse("  https://www.kwestiasmaku.com/przepis/żurek z jajkiem  ");

        assertThat(parsed).isPresent();
        assertThat(parsed.get().toString())
                .isEqualTo("https://www.kwestiasmaku.com/przepis/%C5%BCurek%20z%20jajkiem");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "kwestiasmaku.com", "not a link", "https://", "mailto:cook@example.com",
            "https://exa mple.com:abc/"})
    void rejectsTextThatIsNotALink(String link) {
        assertThat(RecipeLinks.parse(link)).isEmpty();
    }

    @Test
    void rejectsMissingAndTooLongLinks() {
        assertThat(RecipeLinks.parse(null)).isEmpty();
        assertThat(RecipeLinks.parse("https://example.com/" + "a".repeat(RecipeLinks.MAX_LENGTH))).isEmpty();
        assertThat(RecipeLinks.parse("https://example.com/" + "ż".repeat(400))).isEmpty();
        assertThat(RecipeLinks.parse("https://example.com/" + "ż".repeat(300))).isPresent();
    }

    @Test
    void acceptsWebLinksOnStandardPorts() {
        assertThat(RecipeLinks.problem(URI.create("https://example.com/a"), RecipeLinks.WEB_PORTS)).isEmpty();
        assertThat(RecipeLinks.problem(URI.create("HTTP://example.com:80/a"), RecipeLinks.WEB_PORTS)).isEmpty();
        assertThat(RecipeLinks.problem(URI.create("https://example.com:443/a"), RecipeLinks.WEB_PORTS)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"ftp://example.com/a", "file://server/etc/passwd", "https://user:secret@example.com/",
            "https://example.com:8080/", "http://example.com:22/"})
    void rejectsOtherSchemesPortsAndCredentials(String link) {
        assertThat(RecipeLinks.problem(URI.create(link), RecipeLinks.WEB_PORTS)).contains(RecipeLinks.ADDRESS_NOT_ALLOWED);
    }

    @Test
    void rejectsLinksWithoutHost() {
        assertThat(RecipeLinks.problem(URI.create("/relative/path"), RecipeLinks.WEB_PORTS))
                .contains(RecipeLinks.LINK_INVALID);
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://www.tiktok.com/@cook/video/1", "https://vm.tiktok.com/abc", "https://youtu.be/abc",
            "https://m.youtube.com/watch?v=1", "https://www.instagram.com/p/abc/", "https://YouTube.com./shorts/1"})
    void recognisesPlatformsThatAreNotSupportedYet(String link) {
        assertThat(RecipeLinks.platformNotSupportedYet(URI.create(link))).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://www.kwestiasmaku.com/", "https://nottiktok.com/", "https://youtube.com.example.org/"})
    void letsOtherSitesThrough(String link) {
        assertThat(RecipeLinks.platformNotSupportedYet(URI.create(link))).isFalse();
    }

    @Test
    void labelsLinksWithTheirDomain() {
        assertThat(RecipeLinks.label(URI.create("https://www.Kwestiasmaku.com/przepis"))).isEqualTo("kwestiasmaku.com");
        assertThat(RecipeLinks.label(URI.create("https://aniagotuje.pl/przepis"))).isEqualTo("aniagotuje.pl");
    }
}
