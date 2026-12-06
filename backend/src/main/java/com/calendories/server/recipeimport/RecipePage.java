package com.calendories.server.recipeimport;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.select.NodeTraversor;
import org.jsoup.select.NodeVisitor;
import tools.jackson.core.JacksonException;
import tools.jackson.core.json.JsonReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.charset.Charset;
import java.time.Duration;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

final class RecipePage {

    record Content(String text, URI photo) {
    }

    static final int MIN_TEXT_LENGTH = 200;
    static final String RECIPES_SEPARATOR = "\n\n---\n\n";
    static final String PAGE_TEXT_HEADER = "\n\n---\n\nPage text:\n";

    private static final int MAX_DEPTH = 20;
    private static final String RECIPE_TYPE = "recipe";
    private static final String NOISE = "script, style, noscript, nav, header, footer, aside, form, iframe, svg, "
            + "template, button, dialog";
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS, JsonReadFeature.ALLOW_TRAILING_COMMA,
                    JsonReadFeature.ALLOW_JAVA_COMMENTS)
            .build();

    private RecipePage() {
    }

    static Optional<Content> read(byte[] body, Charset charset, URI uri) {
        Document document = parse(body, charset, uri);
        List<JsonNode> recipes = structuredRecipes(document);
        if (!recipes.isEmpty()) {
            String text = recipes.stream().map(RecipePage::describe).collect(Collectors.joining(RECIPES_SEPARATOR));
            String pageText = recipes.stream().anyMatch(recipe -> steps(recipe).isEmpty()) ? pageText(document) : "";
            if (!pageText.isBlank()) {
                text = text + PAGE_TEXT_HEADER + pageText;
            }
            URI photo = recipes.size() == 1
                    ? image(recipes.getFirst().get("image"), uri).or(() -> openGraphImage(document, uri)).orElse(null)
                    : null;
            return Optional.of(new Content(limit(text), photo));
        }
        String text = pageText(document);
        if (text.length() < MIN_TEXT_LENGTH) {
            return Optional.empty();
        }
        String title = document.title().isBlank() ? "" : document.title().trim() + "\n\n";
        return Optional.of(new Content(limit(title + text), openGraphImage(document, uri).orElse(null)));
    }

    private static Document parse(byte[] body, Charset charset, URI uri) {
        try {
            return Jsoup.parse(new ByteArrayInputStream(body), charset == null ? null : charset.name(),
                    uri.toString());
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    private static String limit(String text) {
        return text.length() > RecipeImportService.MAX_TEXT_LENGTH
                ? text.substring(0, RecipeImportService.MAX_TEXT_LENGTH) : text;
    }

    static List<JsonNode> structuredRecipes(Document document) {
        Set<JsonNode> found = new LinkedHashSet<>();
        for (Element script : document.select("script[type=application/ld+json]")) {
            tree(script.data()).ifPresent(tree -> collect(tree, found, 0));
        }
        return found.stream().filter(recipe -> !ingredients(recipe).isEmpty()).toList();
    }

    private static Optional<JsonNode> tree(String json) {
        try {
            return Optional.ofNullable(JSON.readTree(json));
        } catch (JacksonException exception) {
            return Optional.empty();
        }
    }

    private static void collect(JsonNode node, Set<JsonNode> found, int depth) {
        if (node == null || depth > MAX_DEPTH) {
            return;
        }
        if (node.isObject() && isRecipe(node.get("@type"))) {
            found.add(node);
            return;
        }
        if (node.isObject() || node.isArray()) {
            for (JsonNode child : node) {
                collect(child, found, depth + 1);
            }
        }
    }

    private static boolean isRecipe(JsonNode type) {
        if (type == null) {
            return false;
        }
        if (type.isArray()) {
            for (JsonNode element : type) {
                if (isRecipe(element)) {
                    return true;
                }
            }
            return false;
        }
        String name = type.asString();
        int separator = Math.max(name.lastIndexOf('/'), name.lastIndexOf(':'));
        return name.substring(separator + 1).equalsIgnoreCase(RECIPE_TYPE);
    }

    private static String describe(JsonNode recipe) {
        StringBuilder text = new StringBuilder();
        line(text, "Name", plain(recipe.get("name")));
        line(text, "Servings", servings(recipe.get("recipeYield")));
        line(text, "Total time", time(recipe.get("totalTime")));
        line(text, "Preparation time", time(recipe.get("prepTime")));
        line(text, "Cooking time", time(recipe.get("cookTime")));
        text.append("\nIngredients:\n");
        ingredients(recipe).forEach(ingredient -> text.append("- ").append(ingredient).append('\n'));
        List<String> steps = steps(recipe);
        if (!steps.isEmpty()) {
            text.append("\nInstructions:\n");
            steps.forEach(step -> text.append(step).append('\n'));
        }
        return text.toString().trim();
    }

    private static List<String> steps(JsonNode recipe) {
        List<String> steps = new ArrayList<>();
        instructions(recipe.get("recipeInstructions"), steps, 0);
        return steps;
    }

    private static void line(StringBuilder text, String label, String value) {
        if (!value.isBlank()) {
            text.append(label).append(": ").append(value).append('\n');
        }
    }

    private static List<String> ingredients(JsonNode recipe) {
        JsonNode ingredients = recipe.has("recipeIngredient") ? recipe.get("recipeIngredient") : recipe.get("ingredients");
        List<String> lines = new ArrayList<>();
        if (ingredients == null) {
            return lines;
        }
        if (ingredients.isArray()) {
            for (JsonNode ingredient : ingredients) {
                String line = plain(ingredient);
                if (!line.isBlank()) {
                    lines.add(line);
                }
            }
        } else if (!plain(ingredients).isBlank()) {
            lines.add(plain(ingredients));
        }
        return lines;
    }

    private static void instructions(JsonNode node, List<String> steps, int depth) {
        if (node == null || depth > MAX_DEPTH) {
            return;
        }
        if (node.isArray()) {
            for (JsonNode element : node) {
                instructions(element, steps, depth + 1);
            }
            return;
        }
        if (!node.isObject()) {
            Arrays.stream(text(node).split("\n")).map(step -> step.replaceFirst("^\\s*[-•*]\\s*", "").trim())
                    .filter(step -> !step.isEmpty())
                    .forEach(step -> steps.add("- " + step));
            return;
        }
        if (node.has("itemListElement")) {
            String name = plain(node.get("name"));
            if (!name.isBlank()) {
                steps.add(name + ":");
            }
            instructions(node.get("itemListElement"), steps, depth + 1);
            return;
        }
        String name = plain(node.get("name"));
        String body = plain(node.get("text"));
        if (body.isBlank()) {
            body = name;
        } else if (!name.isBlank() && !body.startsWith(name.replaceAll("[.…]+$", ""))) {
            body = "[" + name + "] " + body;
        }
        if (!body.isBlank()) {
            steps.add("- " + body);
        }
    }

    private static String servings(JsonNode node) {
        if (node == null) {
            return "";
        }
        if (node.isArray()) {
            for (JsonNode element : node) {
                String value = plain(element);
                if (!value.isBlank()) {
                    return value;
                }
            }
            return "";
        }
        return plain(node);
    }

    private static String time(JsonNode node) {
        String value = plain(node);
        if (value.isBlank()) {
            return "";
        }
        try {
            long minutes = Duration.parse(value.replaceFirst("^P0DT", "PT")).toMinutes();
            return minutes > 0 ? minutes + " min" : "";
        } catch (DateTimeParseException exception) {
            return value;
        }
    }

    private static String plain(JsonNode node) {
        if (node == null || node.isNull() || node.isObject() || node.isArray()) {
            return "";
        }
        return Jsoup.parseBodyFragment(node.asString()).text().trim();
    }

    private static String text(JsonNode node) {
        String value = node.asString();
        return value.contains("<") ? lines(Jsoup.parseBodyFragment(value).body()) : Jsoup.parse(value).wholeText();
    }

    private static Optional<URI> image(JsonNode node, URI page) {
        if (node == null) {
            return Optional.empty();
        }
        if (node.isArray()) {
            for (JsonNode element : node) {
                Optional<URI> found = image(element, page);
                if (found.isPresent()) {
                    return found;
                }
            }
            return Optional.empty();
        }
        if (node.isObject()) {
            return image(node.has("url") ? node.get("url") : node.get("contentUrl"), page);
        }
        return link(node.asString(), page);
    }

    private static Optional<URI> openGraphImage(Document document, URI page) {
        Element meta = document.selectFirst("meta[property=og:image], meta[name=og:image]");
        if (meta == null || meta.attr("content").toLowerCase(Locale.ROOT).contains("logo")) {
            return Optional.empty();
        }
        return link(meta.attr("content"), page);
    }

    private static Optional<URI> link(String value, URI page) {
        if (value == null || value.isBlank()) {
            return Optional.empty();
        }
        try {
            return RecipeLinks.parse(page.resolve(value.trim().replace(" ", "%20")).toString());
        } catch (IllegalArgumentException exception) {
            return Optional.empty();
        }
    }

    static String pageText(Document document) {
        Document copy = document.clone();
        copy.select(NOISE).remove();
        for (String selector : List.of("[itemtype~=(?i)schema\\.org/Recipe$]", "article", "main", "[role=main]")) {
            Element candidate = copy.selectFirst(selector);
            if (candidate != null) {
                String text = lines(candidate);
                if (text.length() >= MIN_TEXT_LENGTH) {
                    return text;
                }
            }
        }
        return copy.body() == null ? "" : lines(copy.body());
    }

    private static String lines(Element root) {
        StringBuilder text = new StringBuilder();
        NodeTraversor.traverse(new NodeVisitor() {
            @Override
            public void head(Node node, int depth) {
                if (node instanceof TextNode textNode) {
                    text.append(textNode.text());
                } else if (node instanceof Element element && (element.isBlock() || element.nameIs("br"))) {
                    text.append('\n');
                    if (element.nameIs("li")) {
                        text.append("- ");
                    }
                }
            }

            @Override
            public void tail(Node node, int depth) {
                if (node instanceof Element element && element.isBlock()) {
                    text.append('\n');
                }
            }
        }, root);
        return Arrays.stream(text.toString().split("\n"))
                .map(line -> line.replaceAll("\\s+", " ").trim())
                .filter(line -> !line.isEmpty() && !line.equals("-"))
                .collect(Collectors.joining("\n"));
    }
}
