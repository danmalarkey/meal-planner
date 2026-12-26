import { parseImportedIngredient } from './recipe-import';

describe('recipe import ingredient quantities', () => {
  it('preserves the source line and separates the quantity, unit, and ingredient', () => {
    const ingredient = parseImportedIngredient('1 1/2 cups cherry tomatoes, halved');
    expect(ingredient).toEqual({
      name: 'cherry tomatoes',
      displayName: 'cherry tomatoes, halved',
      category: 'Produce',
      quantity: 1.5,
      unit: 'cup',
      text: '1 1/2 cups cherry tomatoes, halved'
    });
  });

  it('leaves ranges qualitative and recognizes single ingredient counts', () => {
    expect(parseImportedIngredient('1–2 tsp salt')).toEqual(jasmine.objectContaining({
      name: 'salt', displayName: '1–2 tsp salt', quantity: null
    }));
    expect(parseImportedIngredient('6 tomatoes')).toEqual(jasmine.objectContaining({
      name: 'tomatoes', quantity: 6, unit: null
    }));
  });
});
