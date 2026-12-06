package com.calendories.server.recipeimport;

import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Component
public class OpenRouterRecipeReader implements RecipeReader {

    static final String PROMPT = """
            You read cooking recipes from screenshots, photos and pasted text and return them as JSON.
            Answer with one JSON object and nothing else, in this shape:
            {"recipes": [{"name": "", "portions": 1, "prep_time": 0, "oven_temperature": 0, "oven_time": 0, "oven_mode": "", "appliance": "",
              "dish_photo": 0,
              "ingredients": [{"name": "", "search": "", "amount": 0, "unit": "", "grams": 0, "section": "",
                "alternatives": [{"name": "", "search": "", "amount": 0, "unit": "", "grams": 0}]}],
              "steps": [{"name": "", "text": ""}]}]}
            Rules:
            - Write every name, ingredient and step in %s, translating when the source uses another language.
            - "unit" is exactly one of these codes and never any other word: g, ml, piece, tbsp, tsp, cup, pinch,
              clove, slice. "amount" is the number of that unit, so "1 kg" is amount 1000 with unit "g" and
              "1,5 l" is amount 1500 with unit "ml".
            - Convert kilograms, litres, ounces, pounds, American cups and every other unit to g or ml. Use "cup"
              only for a Polish glass of 250 ml ("szklanka"), never for cups in an English recipe, and keep
              spoons, pinches, cloves, slices and pieces as they are. Write a handful, a bunch or a package as
              g or ml.
            - When the source gives no amount, estimate a usual amount for this recipe in g or ml. Use amount 1 with
              unit "pinch" only for salt, pepper and other dry spices "to taste".
            - A Polish "łyżka" is "tbsp" and "łyżeczka" is "tsp".
            - A Polish "kostka masła" weighs 200 g and an American stick of butter 113 g.
            - "grams" is your estimate of the ingredient weight in grams, or millilitres for liquids, always above 0.
            - "search" is a short generic product name in %s to look up in a food database, without brands,
              amounts or preparation, for example "olive oil" for "2 tbsp of extra virgin olive oil". Write it in
              %s even when the source uses another language.
            - "section" is the heading the source puts above or before the ingredient, such as "Dough", "Sauce" or
              "To serve", written in %s without a colon. Use "" when the ingredient has no such heading, when the
              heading only says "Ingredients" and when the source does not split its ingredients into groups. Never
              group ingredients yourself when the source does not.
            - When the source lets the cook pick one of several foods for one ingredient, for example "rice or
              millet", "name" and "search" describe the first food and "alternatives" lists the other foods with
              their own "name" and "search" in %s. Give each of them "amount", "unit" and "grams" like for an
              ingredient, using its own amount when the source gives one, for example "100 g butter or 80 g
              coconut oil", and the amount of the first food otherwise. Otherwise "alternatives" is an empty list.
              Never list brands, optional extras or other variants of the same food there.
            - "portions" is the number of servings, "prep_time" the total time in minutes, 0 when unknown.
            - "appliance" is "AIR_FRYER" when the recipe cooks in an air fryer, "OVEN" when it uses an oven, or ""
              when it uses neither.
            - "oven_temperature" is the temperature in degrees Celsius the recipe asks to preheat or cook at in that
              appliance, converted from Fahrenheit when needed, or 0 when the recipe uses neither. When the recipe
              uses several temperatures, give the first one.
            - "oven_time" is how many minutes the dish stays in that appliance, adding up every stage of baking or
              air frying, or 0 when the recipe does not say or uses neither. When the source gives a range, use the
              longer time.
            - "oven_mode" is "TOP_BOTTOM" for top and bottom heat ("góra-dół"), "FAN" for fan or convection
              ("termoobieg"), "GRILL" for the grill, or "" when the recipe does not say or uses an air fryer.
            - Each step is one instruction. Use "name" only when the source gives the step a title.
            - Images are numbered from 1 in the order they are sent. Several images can show parts of one recipe.
            - "dish_photo" is the number of the image that mainly shows the prepared dish, not text, a screen or
              a person, or 0 when there is no such image.
            - Ignore calories and nutrition values from the source.
            - When the source contains several recipes, return each of them.
            - When there is no recipe or it cannot be read, return {"recipes": []}.
            """;

    private final OpenRouterChat chat;

    public OpenRouterRecipeReader(OpenRouterChat chat) {
        this.chat = chat;
    }

    @Override
    public List<ExtractedRecipe> read(ImportSource source, Locale language) {
        return ExtractedRecipeParser.parse(chat.complete(prompt(language), parts(source)));
    }

    static String prompt(Locale language) {
        String languageName = language.getDisplayLanguage(Locale.ENGLISH);
        return PROMPT.formatted(languageName, languageName, languageName, languageName, languageName);
    }

    static List<Map<String, Object>> parts(ImportSource source) {
        List<Map<String, Object>> parts = new ArrayList<>();
        if (source.text() != null && !source.text().isBlank()) {
            parts.add(Map.of("type", "text", "text", source.text()));
        }
        for (int index = 0; index < source.images().size(); index++) {
            ImportSource.Image image = source.images().get(index);
            String data = "data:" + image.type().contentType() + ";base64," + Base64.getEncoder().encodeToString(image.content());
            if (source.images().size() > 1) {
                parts.add(Map.of("type", "text", "text", "Image " + (index + 1)));
            }
            parts.add(Map.of("type", "image_url", "image_url", Map.of("url", data)));
        }
        return parts;
    }
}
