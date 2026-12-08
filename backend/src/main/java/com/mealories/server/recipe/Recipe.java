package com.mealories.server.recipe;

import com.mealories.server.handler.InputChecks;
import com.fasterxml.jackson.annotation.JsonGetter;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonSetter;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.Fetch;
import org.hibernate.annotations.FetchMode;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Entity
@Table(name = "recipes")
@Data
@NoArgsConstructor
public class Recipe {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private String name;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "recipe_images", joinColumns = @JoinColumn(name = "recipe_id"))
    @OrderColumn(name = "position")
    @Fetch(FetchMode.SUBSELECT)
    private List<RecipeImage> images = new ArrayList<>();

    @Transient
    @JsonIgnore
    private boolean imagesSent;

    private Double kcal = 0.0;
    private Double protein = 0.0;
    private Double fat = 0.0;
    private Double carbs = 0.0;

    @Column(name = "prep_time")
    @JsonProperty("prep_time")
    private Integer prepTime = 0;

    private Double portions = 1.0;

    @Column(name = "oven_temperature")
    @JsonProperty("oven_temperature")
    private Integer ovenTemperature;

    @Column(name = "oven_time")
    @JsonProperty("oven_time")
    private Integer ovenTime;

    @Enumerated(EnumType.STRING)
    @Column(name = "oven_mode", length = 20)
    @JsonProperty("oven_mode")
    private OvenMode ovenMode;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private CookingAppliance appliance;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "instructions")
    private List<RecipeStep> steps;

    @Column(name = "source_url", length = 2048)
    @JsonProperty("source_url")
    private String sourceUrl;

    @Column(name = "is_archived", nullable = false)
    private Boolean isArchived = false;

    @Column(name = "created_by")
    private UUID createdBy;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    private RecipeVisibility visibility = RecipeVisibility.PRIVATE;

    @Transient
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    private boolean own;

    @Transient
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    private boolean saved;

    @OneToMany(mappedBy = "recipe", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
    @Fetch(FetchMode.SELECT)
    @BatchSize(size = 100)
    @OrderBy("position")
    private List<RecipeIngredient> ingredients;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private OffsetDateTime createdAt;

    public Double getKcal() {
        return nutrition().map(RecipeNutrition::kcal).orElse(kcal);
    }

    public Double getProtein() {
        return nutrition().map(RecipeNutrition::protein).orElse(protein);
    }

    public Double getFat() {
        return nutrition().map(RecipeNutrition::fat).orElse(fat);
    }

    public Double getCarbs() {
        return nutrition().map(RecipeNutrition::carbs).orElse(carbs);
    }

    @JsonGetter("instructions")
    public List<String> legacyInstructions() {
        if (steps == null) {
            return List.of();
        }
        return steps.stream()
                .map(step -> step.text().isBlank() && step.name() != null ? step.name() : step.text())
                .toList();
    }

    @JsonSetter("instructions")
    public void applyLegacyInstructions(List<RecipeStep> legacySteps) {
        if (steps == null) {
            steps = legacySteps;
        }
    }

    @JsonSetter("images")
    public void applySentImages(List<RecipeImage> sentImages) {
        images = sentImages;
        imagesSent = true;
    }

    void requireValidStoredNutrition() {
        InputChecks.requireNutrition(kcal, protein, fat, carbs);
    }

    void copyStoredNutrition(Recipe source) {
        kcal = source.kcal;
        protein = source.protein;
        fat = source.fat;
        carbs = source.carbs;
    }

    private Optional<RecipeNutrition> nutrition() {
        return RecipeNutrition.perPortion(ingredients, portions);
    }
}
