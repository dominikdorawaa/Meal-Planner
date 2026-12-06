import { describe, expect, it } from 'vitest';
import {
  defaultMeasure,
  findMeasure,
  genericMeasures,
  initialMeasureValues,
  measureBaseAmount,
  measureLabel,
  measureListName,
  measureName,
  measureRowLabel,
  measureRowUnit,
  productMeasures,
  shoppingUnit,
  unitLabel,
  withBaseUnit,
} from './measures';
import { measure, withGenericMeasures, withMeasures } from './measureFixtures';
import { setLanguage, t } from '../i18n';

const banana = withMeasures({ unit: '100g' }, measure('piece', 120, true), measure('package', 1000));
const milk = withMeasures({ unit: '100ml' }, measure('cup', 250));
const egg = { unit: 'pc' };
const tbsp = measure('tbsp', 25);

describe('productMeasures', () => {
  it('keeps the order sent by the server', () => {
    expect(productMeasures(banana).map(item => item.code)).toEqual(['piece', 'package', 'g']);
  });

  it('falls back to the base unit when the product has no measures yet', () => {
    expect(productMeasures({ unit: '100ml' })).toEqual([{ code: 'ml', base_amount: 1, default: true, names: null, max_amount: 5000 }]);
    expect(productMeasures(egg)).toEqual([{ code: 'piece', base_amount: 1, default: true, names: null, max_amount: 100 }]);
  });
});

describe('defaultMeasure', () => {
  it('picks the measure marked as default', () => {
    expect(defaultMeasure(banana).code).toBe('piece');
    expect(defaultMeasure(milk).code).toBe('ml');
  });

  it('picks the first measure when none is marked as default', () => {
    expect(defaultMeasure({ unit: '100g', measures: [{ ...tbsp, default: false }] }).code).toBe('tbsp');
  });
});

describe('measureName', () => {
  it('declines the name by the amount in Polish', () => {
    expect(measureName(tbsp.names, 1, 'pl')).toBe('łyżka');
    expect(measureName(tbsp.names, 3, 'pl')).toBe('łyżki');
    expect(measureName(tbsp.names, 5, 'pl')).toBe('łyżek');
    expect(measureName(tbsp.names, 0.5, 'pl')).toBe('łyżki');
  });

  it('uses English forms and falls back to another language', () => {
    expect(measureName(tbsp.names, 2, 'en')).toBe('tablespoons');
    expect(measureName({ pl: { one: 'garść' } }, 1, 'en')).toBe('garść');
    expect(measureName({ en: { one: 'handful' } }, 1, 'pl')).toBe('handful');
    expect(measureName({ pl: { many: 'garści' } }, 2, 'pl')).toBe('garści');
    expect(measureName({ pl: { one: 'garść' } }, 2, 'pl')).toBe('garść');
    expect(measureName({ pl: {} }, 2, 'pl')).toBeNull();
    expect(measureName(null, 1)).toBeNull();
  });
});

describe('measureListName', () => {
  it('uses the plural form for lists of measures', () => {
    expect(measureListName(tbsp.names, 'pl')).toBe('łyżki');
    expect(measureListName(tbsp.names, 'en')).toBe('tablespoons');
    expect(measureListName({ pl: { one: 'garść' } }, 'pl')).toBe('garść');
    expect(measureListName({ pl: {} }, 'pl')).toBeNull();
    expect(measureListName(undefined)).toBeNull();
  });
});

describe('labels', () => {
  it('names measures without names by their short unit', () => {
    expect(measureLabel({ code: 'piece', names: null }, 2)).toBe(t('units.szt'));
    expect(measureLabel({ code: 'package', names: null }, 2)).toBe(t('units.opak'));
    expect(measureLabel({ code: 'g', names: null }, 2)).toBe('g');
    expect(unitLabel('szt', 2)).toBe(t('units.szt'));
    expect(unitLabel('opak', 2)).toBe(t('units.opak'));
    expect(unitLabel('piece', 2, banana)).toBe('sztuki');
    expect(unitLabel('tbsp', 2, banana)).toBe('łyżki');
    expect(unitLabel('handful', 2, banana)).toBe('handful');
  });

  it('names kitchen units of imported ingredients in the right form', () => {
    expect(unitLabel('tbsp', 1)).toBe('łyżka');
    expect(unitLabel('tsp', 2)).toBe('łyżeczki');
    expect(unitLabel('cup', 5)).toBe('szklanek');
    expect(unitLabel('clove', 1.5)).toBe('ząbka');
    expect(unitLabel('pinch', 22)).toBe('szczypty');
    expect(unitLabel('slice', 12)).toBe('plastrów');
  });

  it('names kitchen units in English', () => {
    setLanguage('en');
    try {
      expect(unitLabel('tbsp', 1)).toBe('tablespoon');
      expect(unitLabel('cup', 1.5)).toBe('cups');
    } finally {
      setLanguage('pl');
    }
  });

  it('describes each amount row', () => {
    expect(measureRowLabel(banana, banana.measures[0])).toBe(t('amount.countOf', { name: 'sztuki' }));
    expect(measureRowLabel(banana, banana.measures[2])).toBe(t('amount.grams'));
    expect(measureRowLabel(egg, productMeasures(egg)[0])).toBe(t('amount.pieces'));
    expect(measureRowLabel(banana, { code: 'handful', base_amount: 30, max_amount: 10 })).toBe(t('amount.countOf', { name: 'handful' }));
    expect(measureRowUnit(banana, banana.measures[0], 2)).toBe(t('amount.measureOf', { name: 'sztuki', amount: '240 g' }));
    expect(measureRowUnit(milk, milk.measures[1], 1)).toBe(t('amount.measureOf', { name: 'szklanka', amount: '250 ml' }));
    expect(measureRowUnit(milk, milk.measures[1], 0)).toBe(t('amount.measureOf', { name: 'szklanek', amount: '250 ml' }));
    expect(measureRowUnit({ unit: '100ml' }, measure('tbsp', 15), 2)).toBe(t('amount.measureOf', { name: 'łyżki', amount: '30 ml' }));
    expect(measureRowUnit(banana, measure('pinch', 0.5), 3)).toBe(t('amount.measureOf', { name: 'szczypty', amount: '1.5 g' }));
    expect(measureRowUnit(banana, banana.measures[2], 100)).toBe('g');
    expect(measureRowUnit(egg, productMeasures(egg)[0], 2)).toBe(t('units.szt'));
  });
});

describe('findMeasure', () => {
  it('treats grams and milliliters as the same base measure', () => {
    expect(findMeasure(milk, 'g')?.code).toBe('ml');
    expect(findMeasure(banana, 'ml')?.code).toBe('g');
    expect(findMeasure(egg, 'g')).toBeNull();
  });

  it('restores an amount saved in the old base unit', () => {
    expect(initialMeasureValues(milk, { amount: 200, unit: 'g' })).toEqual({ ml: 200, cup: 1 });
    expect(initialMeasureValues(milk, { amount: 2, unit: 'mug' })).toEqual({ ml: 100, cup: 1 });
  });
});

describe('measureBaseAmount', () => {
  it('turns an amount of a measure into grams or milliliters', () => {
    expect(measureBaseAmount(banana, 'piece', 2)).toBe(240);
    expect(measureBaseAmount(milk, 'ml', 150)).toBe(150);
    expect(measureBaseAmount(milk, 'piece', 1)).toBeNull();
  });
});

describe('genericMeasures', () => {
  const genericMilk = withGenericMeasures(milk);

  it('offers kitchen measures the product does not have and none for products counted in pieces', () => {
    expect(genericMeasures(genericMilk).map(item => item.code)).toEqual(['tbsp', 'tsp', 'pinch']);
    expect(genericMeasures(milk)).toEqual([]);
    expect(genericMeasures({ ...egg, generic_measures: [tbsp] })).toEqual([]);
  });

  it('finds, names and converts a generic measure like the product own ones', () => {
    expect(findMeasure(genericMilk, 'tbsp')?.base_amount).toBe(15);
    expect(findMeasure(genericMilk, 'cup')?.base_amount).toBe(250);
    expect(measureBaseAmount(genericMilk, 'tbsp', 2)).toBe(30);
    expect(unitLabel('tbsp', 2, genericMilk)).toBe('łyżki');
    expect(shoppingUnit('tsp', genericMilk)).toBe('łyżeczki');
  });

  it('starts every generic measure at one and restores a saved one', () => {
    const values = initialMeasureValues(genericMilk, { amount: 3, unit: 'tbsp' });
    expect(values).toMatchObject({ ml: 100, cup: 1, tbsp: 3, tsp: 1, pinch: 1 });
  });
});

describe('withBaseUnit', () => {
  it('shows a product measured in grams in millilitres and leaves other cases alone', () => {
    const inMillilitres = withBaseUnit(banana, 'ml');

    expect(inMillilitres.unit).toBe('100ml');
    expect(inMillilitres.measures.map(item => item.code)).toEqual(['piece', 'package', 'ml']);
    expect(withBaseUnit({ unit: '100g' }, 'ml')).toEqual({ unit: '100ml', measures: undefined });
    expect(withBaseUnit(milk, 'g').unit).toBe('100g');
    expect(withBaseUnit(milk, 'ml')).toBe(milk);
    expect(withBaseUnit(banana, 'piece')).toBe(banana);
    expect(withBaseUnit(egg, 'ml')).toBe(egg);
  });

  it('labels grams and millilitres as written', () => {
    expect(unitLabel('ml', 100, banana)).toBe('ml');
    expect(unitLabel('g', 100, milk)).toBe('g');
  });
});
