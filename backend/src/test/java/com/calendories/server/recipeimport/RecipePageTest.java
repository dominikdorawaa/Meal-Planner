package com.calendories.server.recipeimport;

import org.junit.jupiter.api.Test;

import java.net.URI;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

class RecipePageTest {

    private static final URI PAGE = URI.create("https://www.kwestiasmaku.com/przepis/nalesniki");

    private static Optional<RecipePage.Content> read(String html) {
        return read(html, StandardCharsets.UTF_8);
    }

    private static Optional<RecipePage.Content> read(String html, Charset charset) {
        return RecipePage.read(html.getBytes(charset), charset, PAGE);
    }

    private static String page(String head, String body) {
        return "<html><head>" + head + "</head><body>" + body + "</body></html>";
    }

    private static String jsonLd(String json) {
        return "<script type=\"application/ld+json\">" + json + "</script>";
    }

    @Test
    void readsARecipeFromAGraphWithSectionsAndAPhoto() {
        String json = """
                {"@context": "https://schema.org", "@graph": [
                  {"@type": "WebPage", "name": "Naleśniki"},
                  {"@type": ["Recipe", "NewsArticle"], "name": "Naleśniki &amp; dżem",
                   "recipeYield": ["4", "4 porcje"], "totalTime": "PT1H5M", "prepTime": "PT15M", "cookTime": "P0DT50M",
                   "image": {"@type": "ImageObject", "url": "/images/nalesniki.jpg"},
                   "recipeIngredient": ["500 ml mleka", "<b>2 jajka</b>", " "],
                   "recipeInstructions": [
                     {"@type": "HowToSection", "name": "Ciasto", "itemListElement": [
                       {"@type": "HowToStep", "text": "Zmiksuj mleko z jajkami."},
                       {"@type": "HowToStep", "name": "Odpocznij", "text": "Odstaw ciasto na 10 minut."}]},
                     {"@type": "HowToStep", "name": "Smaż naleśniki.", "text": "Smaż naleśniki na patelni."},
                     {"@type": "HowToStep", "name": "Podawaj z dżemem."}]}
                ]}""";

        RecipePage.Content content = read(page(jsonLd(json), "<p>Reklama</p>")).orElseThrow();

        assertThat(content.text()).isEqualTo("""
                Name: Naleśniki & dżem
                Servings: 4
                Total time: 65 min
                Preparation time: 15 min
                Cooking time: 50 min

                Ingredients:
                - 500 ml mleka
                - 2 jajka

                Instructions:
                Ciasto:
                - Zmiksuj mleko z jajkami.
                - [Odpocznij] Odstaw ciasto na 10 minut.
                - Smaż naleśniki na patelni.
                - Podawaj z dżemem.""");
        assertThat(content.photo()).isEqualTo(URI.create("https://www.kwestiasmaku.com/images/nalesniki.jpg"));
    }

    @Test
    void readsPlainTextInstructionsAndOtherTimeFormats() {
        String json = """
                {"@type": "http://schema.org/Recipe", "name": "Kisiel", "recipeYield": 2, "totalTime": "20 minut",
                 "ingredients": "1 opakowanie kisielu", "image": ["", "https://cdn.example.com/kisiel.webp"],
                 "recipeInstructions": "Zagotuj wodę.\\nWsyp kisiel.\\n\\nMieszaj."}""";

        RecipePage.Content content = read(page(jsonLd(json), "")).orElseThrow();

        assertThat(content.text()).isEqualTo("""
                Name: Kisiel
                Servings: 2
                Total time: 20 minut

                Ingredients:
                - 1 opakowanie kisielu

                Instructions:
                - Zagotuj wodę.
                - Wsyp kisiel.
                - Mieszaj.""");
        assertThat(content.photo()).isEqualTo(URI.create("https://cdn.example.com/kisiel.webp"));
    }

    @Test
    void readsHtmlInstructionsAndSkipsUselessFields() {
        String json = """
                {"@type": "schema:Recipe", "name": "Tosty", "totalTime": "PT0M", "recipeYield": [],
                 "recipeIngredient": ["chleb"], "recipeInstructions": "<ol><li>Opiecz chleb.</li><li>Podaj.</li></ol>",
                 "image": {"contentUrl": "https://cdn.example.com/tost.png"}}""";

        RecipePage.Content content = read(page(jsonLd(json), "")).orElseThrow();

        assertThat(content.text()).isEqualTo("""
                Name: Tosty

                Ingredients:
                - chleb

                Instructions:
                - Opiecz chleb.
                - Podaj.""");
        assertThat(content.photo()).isEqualTo(URI.create("https://cdn.example.com/tost.png"));
    }

    @Test
    void returnsEveryRecipeWithoutAPhotoAndSkipsDuplicatesAndBrokenData() {
        String first = """
                {"@type": "Recipe", "name": "Placki", "recipeIngredient": ["mąka"], "image": "https://cdn.example.com/a.jpg"}""";
        String second = """
                [{"@type": "Recipe", "name": "Sos", "recipeIngredient": ["śmietana"]},
                 {"@type": "Recipe", "@id": "#reference"}]""";
        String head = jsonLd(first) + jsonLd(first) + jsonLd(second) + jsonLd("{not json") + jsonLd("");

        RecipePage.Content content = read(page(head, "")).orElseThrow();

        assertThat(content.text()).isEqualTo("Name: Placki\n\nIngredients:\n- mąka" + RecipePage.RECIPES_SEPARATOR
                + "Name: Sos\n\nIngredients:\n- śmietana");
        assertThat(content.photo()).isNull();
    }

    @Test
    void addsThePageTextWhenTheRecipeDataHasNoSteps() {
        String head = jsonLd("{\"@type\": \"Recipe\", \"name\": \"Zupa\", \"recipeIngredient\": [\"woda\"]}");
        String body = "<nav>Menu</nav><article><p>Zagotuj wodę i dopraw do smaku.</p></article>";

        assertThat(read(page(head, body)).orElseThrow().text()).isEqualTo("Name: Zupa\n\nIngredients:\n- woda"
                + RecipePage.PAGE_TEXT_HEADER + "Zagotuj wodę i dopraw do smaku.");
    }

    @Test
    void leavesOutThePageTextWhenEveryRecipeHasSteps() {
        String head = jsonLd("{\"@type\": \"Recipe\", \"name\": \"Zupa\", \"recipeIngredient\": [\"woda\"],"
                + " \"recipeInstructions\": \"Zagotuj wodę.\"}");

        assertThat(read(page(head, "<article><p>Komentarze czytelników.</p></article>")).orElseThrow().text())
                .doesNotContain("Page text", "Komentarze");
    }

    @Test
    void usesTheOpenGraphPhotoWhenTheRecipeHasNone() {
        String head = "<meta property=\"og:image\" content=\"//cdn.example.com/og.jpg\">"
                + jsonLd("{\"@type\": \"Recipe\", \"name\": \"Zupa\", \"recipeIngredient\": [\"woda\"]}");

        assertThat(read(page(head, "")).orElseThrow().photo()).isEqualTo(URI.create("https://cdn.example.com/og.jpg"));
    }

    @Test
    void skipsSiteLogosShownAsThePagePhoto() {
        String head = "<meta property=\"og:image\" content=\"https://cdn.example.com/img/new-og-LOGO1.png\">"
                + jsonLd("{\"@type\": \"Recipe\", \"name\": \"Zupa\", \"recipeIngredient\": [\"woda\"]}");

        assertThat(read(page(head, "")).orElseThrow().photo()).isNull();
    }

    @Test
    void ignoresPhotosThatAreNotWebLinks() {
        String head = "<meta property=\"og:image\" content=\"data:image/png;base64,AAAA\">"
                + jsonLd("{\"@type\": \"Recipe\", \"name\": \"Zupa\", \"recipeIngredient\": [\"woda\"],"
                + " \"image\": {\"name\": \"no link\"}}");

        assertThat(read(page(head, "")).orElseThrow().photo()).isNull();
    }

    @Test
    void readsTheArticleTextWhenThePageHasNoRecipeData() {
        String article = "<article><h1>Pierogi ruskie</h1><p>Najlepsze pierogi babci.</p><ul><li>500 g mąki</li>"
                + "<li>400 g ziemniaków</li></ul><p>Zagnieć ciasto,<br>ulep pierogi i ugotuj je w osolonej wodzie. "
                + "Podawaj ze skwarkami i cebulką.</p><script>track()</script><p>" + "Smacznego! ".repeat(10)
                + "</p></article>";
        String body = "<nav>Menu</nav><header>Logo</header>" + article + "<aside>Polecane</aside><footer>Stopka</footer>";
        String head = "<title>Pierogi | Blog</title><meta property=\"og:image\" content=\"/pierogi.jpg\">"
                + jsonLd("{\"@type\": \"WebSite\"}");

        RecipePage.Content content = read(page(head, body)).orElseThrow();

        assertThat(content.text()).startsWith("""
                Pierogi | Blog

                Pierogi ruskie
                Najlepsze pierogi babci.
                - 500 g mąki
                - 400 g ziemniaków
                Zagnieć ciasto,
                ulep pierogi i ugotuj je w osolonej wodzie. Podawaj ze skwarkami i cebulką.
                Smacznego!""");
        assertThat(content.text()).doesNotContain("Menu", "Logo", "Polecane", "Stopka", "track");
        assertThat(content.photo()).isEqualTo(URI.create("https://www.kwestiasmaku.com/pierogi.jpg"));
    }

    @Test
    void prefersTheRecipeMarkedWithMicrodata() {
        String recipe = "<div itemscope itemtype=\"https://schema.org/Recipe\"><h1>Naleśniki</h1><p>"
                + "Składniki: 500 ml mleka, 2 jajka, 250 g mąki. Zmiksuj wszystko i smaż cienkie placki. ".repeat(3)
                + "</p></div>";
        String body = "<div class=\"menu\"><ul><li>Hity</li><li>Schab</li></ul></div><article>" + recipe
                + "<p>" + "Komentarz czytelnika. ".repeat(20) + "</p></article>";

        String text = read(page("", body)).orElseThrow().text();

        assertThat(text).startsWith("Naleśniki\nSkładniki: 500 ml mleka");
        assertThat(text).doesNotContain("Hity", "Komentarz");
    }

    @Test
    void fallsBackToTheWholePageWhenTheArticleIsTooShort() {
        String body = "<article>Krótko</article><main>Też krótko</main><div>" + "Długi opis przepisu. ".repeat(15)
                + "</div>";

        RecipePage.Content content = read(page("", body)).orElseThrow();

        assertThat(content.text()).startsWith("Krótko\nTeż krótko\nDługi opis przepisu.");
        assertThat(content.photo()).isNull();
    }

    @Test
    void findsNoRecipeOnPagesWithAlmostNoText() {
        assertThat(read(page("<title>App</title>", "<div id=\"root\"></div><script>app()</script>"))).isEmpty();
    }

    @Test
    void cutsVeryLongPagesToTheTextLimit() {
        String body = "<p>" + "Bardzo długi przepis. ".repeat(2000) + "</p>";

        assertThat(read(page("", body)).orElseThrow().text()).hasSize(RecipeImportService.MAX_TEXT_LENGTH);
    }

    @Test
    void detectsTheCharsetFromThePageWhenTheServerDoesNotSendIt() {
        String html = page("<meta charset=\"ISO-8859-2\">", "<p>" + "Żółta zupa. ".repeat(20) + "</p>");

        String text = RecipePage.read(html.getBytes(Charset.forName("ISO-8859-2")), null, PAGE).orElseThrow().text();

        assertThat(text).startsWith("Żółta zupa.");
    }
}
