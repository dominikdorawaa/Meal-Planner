import { describe, expect, it } from 'vitest';
import {
  SECTION_DROP_PREFIX,
  arrangeBySection,
  duplicateSectionIds,
  groupBySection,
  ingredientSectionName,
  moveIngredient,
  newSection,
  removeSection,
  sectionHeading,
  sectionsFromIngredients,
  splitIntoSections,
  withIngredientKey,
} from './ingredientSections';

interface Item {
  name: string;
  key?: string;
  section?: string | null;
  sectionId?: string | null;
}

const names = (items: Item[]) => items.map(item => item.name);

describe('sectionHeading', () => {
  it('ends every section name with exactly one colon', () => {
    expect(sectionHeading(' Mokra panierka ')).toBe('Mokra panierka:');
    expect(sectionHeading('Sos:')).toBe('Sos:');
  });
});

describe('sectionsFromIngredients', () => {
  it('builds sections from the saved section names in order of first use', () => {
    const { sections, ingredients } = sectionsFromIngredients<Item>([
      { name: 'Oil', section: 'Marynata' },
      { name: 'Yogurt', section: 'Sos' },
      { name: 'Chicken', section: ' Marynata ' },
    ]);

    expect(sections.map(section => section.name)).toEqual(['Marynata', 'Sos']);
    expect(names(ingredients)).toEqual(['Oil', 'Chicken', 'Yogurt']);
    expect(ingredients.every(ingredient => ingredient.key)).toBe(true);
  });

  it('keeps a plain list when there are fewer than two sections', () => {
    const { sections, ingredients } = sectionsFromIngredients<Item>([
      { name: 'Oil', section: 'Sos' },
      { name: 'Salt', section: null },
    ]);

    expect(sections).toEqual([]);
    expect(ingredients.map(ingredient => ingredient.sectionId)).toEqual([null, null]);
  });
});

describe('arrangeBySection', () => {
  it('puts ingredients without a known section into the first section', () => {
    const marinade = newSection('Marynata');
    const sauce = newSection('Sos');

    const arranged = arrangeBySection<Item>(
      [{ name: 'Yogurt', sectionId: sauce.id }, { name: 'Salt', sectionId: null }],
      [marinade, sauce],
    );

    expect(arranged).toEqual([{ name: 'Salt', sectionId: marinade.id }, { name: 'Yogurt', sectionId: sauce.id }]);
  });

  it('clears sections when the recipe has none', () => {
    expect(arrangeBySection<Item>([{ name: 'Oil', sectionId: 'gone' }, { name: 'Salt' }], [])).toEqual([
      { name: 'Oil', sectionId: null },
      { name: 'Salt' },
    ]);
  });
});

describe('groupBySection', () => {
  it('returns one group without a header for a plain list', () => {
    expect(groupBySection<Item>([{ name: 'Oil' }], [])).toEqual([{ section: null, items: [{ ingredient: { name: 'Oil' }, index: 0 }] }]);
  });

  it('returns every section, also an empty one, with the list indexes of its ingredients', () => {
    const marinade = newSection('Marynata');
    const sauce = newSection('Sos');
    const groups = groupBySection<Item>([{ name: 'Oil', sectionId: marinade.id }], [marinade, sauce]);

    expect(groups.map(group => group.items.map(item => item.index))).toEqual([[0], []]);
  });
});

describe('splitIntoSections and removeSection', () => {
  it('moves everything to the first section and adds an empty second one', () => {
    const list = splitIntoSections<Item>([{ name: 'Oil' }, { name: 'Salt' }], 'Składniki');

    expect(list.sections.map(section => section.name)).toEqual(['Składniki', '']);
    expect(list.ingredients.every(ingredient => ingredient.sectionId === list.sections[0].id)).toBe(true);
  });

  it('removes a section with its ingredients and goes back to a plain list when one is left', () => {
    const list = splitIntoSections<Item>([{ name: 'Oil' }], 'Marynata');
    const withSauce = { ...list, ingredients: [...list.ingredients, { name: 'Yogurt', sectionId: list.sections[1].id }] };

    const result = removeSection(withSauce, list.sections[1].id);

    expect(result.sections).toEqual([]);
    expect(result.ingredients).toEqual([{ name: 'Oil', sectionId: null }]);
  });

  it('keeps the other sections when more than one is left', () => {
    const first = newSection('A');
    const second = newSection('B');
    const third = newSection('C');

    const result = removeSection<Item>({ sections: [first, second, third], ingredients: [{ name: 'Oil', sectionId: second.id }] }, second.id);

    expect(result.sections).toEqual([first, third]);
    expect(result.ingredients).toEqual([]);
  });
});

describe('moveIngredient', () => {
  const marinade = newSection('Marynata');
  const sauce = newSection('Sos');
  const sections = [marinade, sauce];
  const list: Item[] = [
    { name: 'Oil', key: 'oil', sectionId: marinade.id },
    { name: 'Chicken', key: 'chicken', sectionId: marinade.id },
    { name: 'Yogurt', key: 'yogurt', sectionId: sauce.id },
  ];

  it('reorders ingredients inside a section', () => {
    expect(names(moveIngredient(list, sections, 'chicken', 'oil'))).toEqual(['Chicken', 'Oil', 'Yogurt']);
  });

  it('moves an ingredient into the section of the ingredient it was dropped on', () => {
    const moved = moveIngredient(list, sections, 'oil', 'yogurt');

    expect(names(moved)).toEqual(['Chicken', 'Yogurt', 'Oil']);
    expect(moved[2].sectionId).toBe(sauce.id);
  });

  it('moves an ingredient to the end of a section dropped on its empty area', () => {
    const moved = moveIngredient(list, sections, 'oil', `${SECTION_DROP_PREFIX}${sauce.id}`);

    expect(names(moved)).toEqual(['Chicken', 'Yogurt', 'Oil']);
    expect(moved[2].sectionId).toBe(sauce.id);
  });

  it('reorders a plain list', () => {
    const plain: Item[] = [{ name: 'Oil', key: 'oil' }, { name: 'Salt', key: 'salt' }];

    expect(names(moveIngredient(plain, [], 'oil', 'salt'))).toEqual(['Salt', 'Oil']);
  });

  it('leaves the list unchanged for a drop outside or on unknown items', () => {
    expect(moveIngredient(list, sections, 'oil', null)).toBe(list);
    expect(moveIngredient(list, sections, 'oil', 'oil')).toBe(list);
    expect(moveIngredient(list, sections, 'missing', 'oil')).toBe(list);
    expect(moveIngredient(list, sections, 'oil', 'missing')).toBe(list);
  });
});

describe('ingredientSectionName', () => {
  const fallback = (number: number) => `Part ${number}`;

  it('returns the trimmed name or a numbered fallback for an unnamed section', () => {
    const sections = [newSection(' Marynata '), newSection('  ')];

    expect(ingredientSectionName({ sectionId: sections[0].id }, sections, fallback)).toBe('Marynata');
    expect(ingredientSectionName({ sectionId: sections[1].id }, sections, fallback)).toBe('Part 2');
  });

  it('returns no name for a plain list or an unknown section', () => {
    expect(ingredientSectionName({ sectionId: 'x' }, [], fallback)).toBeNull();
    expect(ingredientSectionName({ sectionId: 'x' }, [newSection('A'), newSection('B')], fallback)).toBeNull();
  });
});

describe('withIngredientKey', () => {
  it('keeps an existing key and gives a new one otherwise', () => {
    expect(withIngredientKey<Item>({ name: 'Oil', key: 'oil' }).key).toBe('oil');
    expect(withIngredientKey<Item>({ name: 'Oil' }).key).toMatch(/^ingredient-/);
  });
});

describe('duplicateSectionIds', () => {
  const fallback = (number: number) => `Part ${number}`;

  it('finds sections with ingredients that would be saved under the same name', () => {
    const sauce = newSection('Sos');
    const otherSauce = newSection(' sos ');
    const unnamed = newSection('');
    const named = newSection('Part 3');
    const empty = newSection('Sos');
    const ingredients = [sauce, otherSauce, unnamed, named].map(section => ({ sectionId: section.id }));

    const duplicates = duplicateSectionIds(ingredients, [sauce, otherSauce, unnamed, named, empty], fallback);

    expect([...duplicates].sort()).toEqual([sauce.id, otherSauce.id, unnamed.id, named.id].sort());
  });

  it('finds nothing when every section with ingredients has its own name', () => {
    const sections = [newSection('Marynata'), newSection('Sos')];

    expect(duplicateSectionIds(sections.map(section => ({ sectionId: section.id })), sections, fallback).size).toBe(0);
  });
});
