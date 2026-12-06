import type { Product } from './apiClient';
import type { ProductPrefill } from './barcodeLookup';
import { isBaseMeasure } from './measures';
import { appliance, ovenMinutes, ovenMode, ovenTemperature, type Appliance, type OvenMode } from './oven';
import type { IngredientDraft, IngredientVariant } from './recipeIngredient';
import { newRecipeImage, type RecipeImage } from './recipeImage';
import { newStepDraft, type RecipeStepDraft } from './recipeSteps';

export const IMPORT_PHOTO_MAX_SIZE = 2000;
export const IMPORT_PHOTO_QUALITY = 0.85;
export const IMPORT_MAX_PHOTOS = 5;
export const IMPORT_TEXT_MAX_LENGTH = 20_000;
export const IMPORT_PDF_MAX_BYTES = 10 * 1024 * 1024;

export interface ImportQuota {
  remaining: number;
  limit: number;
  resets_at: string;
  available: boolean;
}

export interface ImportedIngredient {
  name: string;
  amount: number;
  unit: string;
  product: Product | null;
  estimated?: boolean;
  search?: string | null;
  variants?: IngredientVariant[] | null;
  section?: string | null;
}

export interface ImportedRecipe {
  name: string;
  portions: number;
  prep_time: number;
  oven_temperature?: number | null;
  oven_time?: number | null;
  oven_mode?: string | null;
  appliance?: string | null;
  ingredients: ImportedIngredient[];
  steps: { name: string | null; text: string }[];
  image_url: string | null;
  source_url?: string | null;
}

export type RecipeImportStatus = 'QUEUED' | 'READING' | 'MATCHING' | 'READY' | 'FAILED';

export interface RecipeImportJob {
  id: string;
  status: RecipeImportStatus;
  recipes: { index: number; recipe: ImportedRecipe }[];
  error: string | null;
  created_at: string;
  source_label?: string | null;
}

export interface RecipeImportJobs {
  imports: RecipeImportJob[];
  quota: ImportQuota;
}

export interface ImportJobRecipe {
  id: string;
  index: number;
}

export const IMPORT_POLL_INTERVAL_MS = 2000;

export function isImportRunning(job: RecipeImportJob): boolean {
  return job.status === 'QUEUED' || job.status === 'READING' || job.status === 'MATCHING';
}

export function isImportJobRecipe(value: unknown): value is ImportJobRecipe {
  if (!value || typeof value !== 'object') return false;
  const job = value as Partial<ImportJobRecipe>;
  return typeof job.id === 'string' && typeof job.index === 'number';
}

export interface ImportedRecipeDraft {
  name: string;
  prepTime: string;
  ovenTemperature: string;
  ovenMinutes: string;
  ovenMode: OvenMode | null;
  appliance: Appliance | null;
  portions: string;
  images: RecipeImage[];
  ingredients: IngredientDraft[];
  instructions: RecipeStepDraft[];
  sourceUrl: string;
}

function importedSections(ingredients: ImportedIngredient[], fallback: (number: number) => string): string[] {
  const names = ingredients.map(ingredient => ingredient.section?.trim() || '');
  if (names.every(name => !name) || names.every(name => name)) return names;
  const taken = new Set(names.map(name => name.toLocaleLowerCase('pl')));
  let number = [...new Set(names)].indexOf('') + 1;
  while (taken.has(fallback(number).toLocaleLowerCase('pl'))) number += 1;
  const unnamed = fallback(number);
  return names.map(name => name || unnamed);
}

export function importedRecipeDraft(recipe: ImportedRecipe, sectionFallback: (number: number) => string): ImportedRecipeDraft {
  const sections = importedSections(recipe.ingredients, sectionFallback);
  return {
    name: recipe.name,
    prepTime: recipe.prep_time > 0 ? String(recipe.prep_time) : '',
    ovenTemperature: ovenTemperature(recipe.oven_temperature)?.toString() ?? '',
    ovenMinutes: ovenMinutes(recipe.oven_time)?.toString() ?? '',
    ovenMode: ovenMode(recipe.oven_mode),
    appliance: appliance(recipe.appliance),
    portions: recipe.portions > 0 ? String(recipe.portions) : '1',
    images: recipe.image_url ? [newRecipeImage(recipe.image_url)] : [],
    ingredients: recipe.ingredients.map((ingredient, index) => ({
      name: ingredient.name,
      ...(sections[index] ? { section: sections[index] } : {}),
      amount: Number(ingredient.amount) || 0,
      unit: ingredient.unit,
      product: ingredient.product ?? null,
      estimated: Boolean(ingredient.product && ingredient.estimated),
      search: ingredient.search || undefined,
      variants: ingredient.product && ingredient.variants && ingredient.variants.length > 1
        ? ingredient.variants.filter(variant => Boolean(variant.product))
        : undefined,
    })),
    instructions: recipe.steps.map(step => newStepDraft({ name: step.name ?? '', text: step.text })),
    sourceUrl: recipe.source_url ?? '',
  };
}

export function needsCreating(product: Product | null | undefined): product is Product {
  return Boolean(product && !product.id);
}

export function estimatedProductPayload(product: Product) {
  return {
    name: product.name,
    kcal: product.kcal,
    protein: product.protein,
    fat: product.fat,
    carbs: product.carbs,
    unit: product.unit ?? '100g',
    measures: (product.measures ?? [])
      .filter(measure => !isBaseMeasure(product, measure.code))
      .map(measure => ({ code: measure.code, base_amount: measure.base_amount, default: Boolean(measure.default) })),
  };
}

export function estimatedProductPrefill(product: Product): ProductPrefill {
  return {
    name: product.name,
    kcal: product.kcal,
    protein: product.protein,
    fat: product.fat,
    carbs: product.carbs,
    unit: product.unit ?? '100g',
    measures: product.measures ?? [],
  };
}

export function isImportedRecipe(value: unknown): value is ImportedRecipe {
  if (!value || typeof value !== 'object') return false;
  const recipe = value as Partial<ImportedRecipe>;
  return typeof recipe.name === 'string' && Array.isArray(recipe.ingredients) && Array.isArray(recipe.steps);
}

export interface Countdown {
  hours: number;
  minutes: number;
}

export function countdownTo(resetsAt: string, now: number = Date.now()): Countdown {
  const totalMinutes = Math.max(1, Math.ceil((Date.parse(resetsAt) - now) / 60_000));
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}
