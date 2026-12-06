import { arrayMove } from '@dnd-kit/sortable';

export interface IngredientSection {
  id: string;
  name: string;
}

export interface SectionedIngredient {
  key?: string;
  section?: string | null;
  sectionId?: string | null;
}

export interface SectionGroup<T> {
  section: IngredientSection | null;
  items: { ingredient: T; index: number }[];
}

export interface SectionedList<T> {
  sections: IngredientSection[];
  ingredients: T[];
}

export const SECTION_DROP_PREFIX = 'section-drop:';
export const SECTION_NAME_MAX_LENGTH = 80;

let nextDraftId = 0;

function nextId(prefix: string): string {
  nextDraftId += 1;
  return `${prefix}-${nextDraftId}`;
}

export function sectionHeading(name: string): string {
  const trimmed = name.trim();
  return trimmed.endsWith(':') ? trimmed : `${trimmed}:`;
}

export function newSection(name = ''): IngredientSection {
  return { id: nextId('section'), name };
}

export function withIngredientKey<T extends SectionedIngredient>(ingredient: T): T {
  return ingredient.key ? ingredient : { ...ingredient, key: nextId('ingredient') };
}

export function arrangeBySection<T extends SectionedIngredient>(ingredients: T[], sections: IngredientSection[]): T[] {
  if (sections.length === 0) {
    return ingredients.map(ingredient => (ingredient.sectionId == null ? ingredient : { ...ingredient, sectionId: null }));
  }
  const ids = sections.map(section => section.id);
  const placed = ingredients.map(ingredient => (
    ids.includes(ingredient.sectionId ?? '') ? ingredient : { ...ingredient, sectionId: ids[0] }
  ));
  return ids.flatMap(id => placed.filter(ingredient => ingredient.sectionId === id));
}

export function sectionsFromIngredients<T extends SectionedIngredient>(ingredients: T[]): SectionedList<T> {
  const sections: IngredientSection[] = [];
  const byName = new Map<string, IngredientSection>();
  const keyed = ingredients.map(ingredient => {
    const name = ingredient.section?.trim();
    let section = name ? byName.get(name) : undefined;
    if (name && !section) {
      section = newSection(name);
      byName.set(name, section);
      sections.push(section);
    }
    return withIngredientKey({ ...ingredient, sectionId: section?.id ?? null });
  });
  const kept = sections.length < 2 ? [] : sections;
  return { sections: kept, ingredients: arrangeBySection(keyed, kept) };
}

export function groupBySection<T extends SectionedIngredient>(ingredients: T[], sections: IngredientSection[]): SectionGroup<T>[] {
  const items = ingredients.map((ingredient, index) => ({ ingredient, index }));
  if (sections.length === 0) return [{ section: null, items }];
  return sections.map(section => ({ section, items: items.filter(item => item.ingredient.sectionId === section.id) }));
}

export function splitIntoSections<T extends SectionedIngredient>(ingredients: T[], firstName: string): SectionedList<T> {
  const first = newSection(firstName);
  return {
    sections: [first, newSection()],
    ingredients: ingredients.map(ingredient => ({ ...ingredient, sectionId: first.id })),
  };
}

export function removeSection<T extends SectionedIngredient>(list: SectionedList<T>, sectionId: string): SectionedList<T> {
  const sections = list.sections.filter(section => section.id !== sectionId);
  const ingredients = list.ingredients.filter(ingredient => ingredient.sectionId !== sectionId);
  const kept = sections.length < 2 ? [] : sections;
  return { sections: kept, ingredients: arrangeBySection(ingredients, kept) };
}

export function moveIngredient<T extends SectionedIngredient>(
  ingredients: T[],
  sections: IngredientSection[],
  activeKey: string,
  overId: string | null,
): T[] {
  if (!overId || overId === activeKey) return ingredients;
  const from = ingredients.findIndex(ingredient => ingredient.key === activeKey);
  if (from < 0) return ingredients;
  if (overId.startsWith(SECTION_DROP_PREFIX)) {
    const sectionId = overId.slice(SECTION_DROP_PREFIX.length);
    const moved = { ...ingredients[from], sectionId };
    return arrangeBySection([...ingredients.filter((_, index) => index !== from), moved], sections);
  }
  const to = ingredients.findIndex(ingredient => ingredient.key === overId);
  if (to < 0) return ingredients;
  const sectionId = ingredients[to].sectionId ?? null;
  const moved = arrayMove(ingredients, from, to)
    .map(ingredient => (ingredient.key === activeKey ? { ...ingredient, sectionId } : ingredient));
  return arrangeBySection(moved, sections);
}

export function ingredientSectionName(
  ingredient: SectionedIngredient,
  sections: IngredientSection[],
  fallback: (number: number) => string,
): string | null {
  if (sections.length < 2) return null;
  const index = sections.findIndex(section => section.id === ingredient.sectionId);
  if (index < 0) return null;
  return sections[index].name.trim() || fallback(index + 1);
}

export function duplicateSectionIds(
  ingredients: SectionedIngredient[],
  sections: IngredientSection[],
  fallback: (number: number) => string,
): Set<string> {
  const byName = new Map<string, string[]>();
  sections.forEach((section, index) => {
    if (!ingredients.some(ingredient => ingredient.sectionId === section.id)) return;
    const name = (section.name.trim() || fallback(index + 1)).toLocaleLowerCase('pl');
    byName.set(name, [...(byName.get(name) ?? []), section.id]);
  });
  return new Set([...byName.values()].filter(ids => ids.length > 1).flat());
}
