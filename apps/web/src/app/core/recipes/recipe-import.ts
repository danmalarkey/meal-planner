import { inferGroceryCategory } from '../groceries/grocery-categories';
import { parseDisplayQuantity } from './recipe-scaling';

export interface RecipeImportDraft {
  title: string;
  servings: number | null;
  minutes: number | null;
  ingredients: string[];
  instructions: string[];
  sourceUrl: string | null;
  author: string | null;
  imageUrl: string | null;
}

export interface RecipeImportPreview extends RecipeImportDraft {
  imagePreview: string | null;
}

export interface RecipeImportResult {
  id: string;
  photoSkipped?: boolean;
}

const LEADING_AMOUNT = /^((?:\d+\s+)?\d+[/⁄]\d+|(?:\d+\s*)?[⅛⅙¼⅓⅜½⅝⅔¾⅚⅞]|\d+(?:\.\d+)?)(?=\s|[-–—]\d|$)\s*/u;
const UNITS = new Map<string, string>([
  ['teaspoon', 'tsp'], ['teaspoons', 'tsp'], ['tsp', 'tsp'],
  ['tablespoon', 'tbsp'], ['tablespoons', 'tbsp'], ['tbsp', 'tbsp'],
  ['cup', 'cup'], ['cups', 'cup'],
  ['ounce', 'oz'], ['ounces', 'oz'], ['oz', 'oz'],
  ['pound', 'lb'], ['pounds', 'lb'], ['lb', 'lb'], ['lbs', 'lb'],
  ['gram', 'g'], ['grams', 'g'], ['g', 'g'], ['kg', 'kg'], ['ml', 'ml'], ['l', 'l'],
  ['can', 'can'], ['cans', 'can'], ['clove', 'clove'], ['cloves', 'clove'],
  ['bunch', 'bunch'], ['bunches', 'bunch'], ['stick', 'stick'], ['sticks', 'stick'],
  ['package', 'package'], ['packages', 'package'], ['pinch', 'pinch'], ['pinches', 'pinch']
]);

export function parseImportedIngredient(text: string) {
  const source = text.trim();
  const amount = source.match(LEADING_AMOUNT);
  let quantity: number | null = null;
  let unit: string | null = null;
  let remainder = source;

  if (amount) {
    const fraction = amount[1].match(/^(?:(\d+)\s+)?(\d+)[/⁄](\d+)$/u);
    const parsed = fraction
      ? Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3])
      : parseDisplayQuantity(amount[1]);
    if (Number.isFinite(parsed) && parsed < 100_000_000) {
      quantity = parsed;
    }
    remainder = source.slice(amount[0].length);
    const range = remainder.match(/^(?:[-–—]|to)\s*/i);
    const upper = range && remainder.slice(range[0].length).match(LEADING_AMOUNT);
    if (upper && range) {
      quantity = null;
      remainder = remainder.slice(range[0].length + upper[0].length);
    }
    const unitWord = remainder.match(/^(\S+)\s+/u);
    unit = unitWord ? UNITS.get(unitWord[1].toLowerCase().replace(/\.$/, '')) ?? null : null;
    if (unitWord && unit) remainder = remainder.slice(unitWord[0].length).replace(/^of\s+/i, '');
  }

  const name = remainder.replace(/\([^)]*\)/g, '').split(',')[0].trim() || remainder.trim() || source;
  return {
    name,
    displayName: quantity === null ? source : remainder.trim() || name,
    category: inferGroceryCategory(name),
    quantity,
    unit,
    text: source
  };
}
