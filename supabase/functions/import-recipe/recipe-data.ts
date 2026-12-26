import { parse, parseFragment, type DefaultTreeAdapterMap } from 'npm:parse5@7.3.0';

type HtmlNode = DefaultTreeAdapterMap['node'];

export function readRecipeData(html: string) {
  return readStructuredRecipe(structuredDataBlocks(html));
}

function* structuredDataBlocks(html: string): Iterable<string> {
  const pending = children(parse(html)).reverse();
  while (pending.length) {
    const node = pending.pop()!;
    if ('tagName' in node && node.tagName === 'script' &&
      node.attrs.some(({ name, value }) => name === 'type' && value.toLowerCase().trim() === 'application/ld+json')) {
      yield children(node).map((child) => 'value' in child ? child.value : '').join('');
    } else {
      for (const child of children(node).reverse()) pending.push(child);
    }
  }
}

export function readStructuredRecipe(blocks: Iterable<string>) {
  let best: Record<string, unknown> | null = null;
  for (const block of blocks) {
    try {
      const recipe = findRecipe(JSON.parse(block));
      if (recipe) {
        best ??= recipe;
        if (recipe.recipeIngredient && recipe.recipeInstructions) {
          best = recipe;
          break;
        }
      }
    } catch {
      // Continue looking for a recipe in the other structured-data blocks.
    }
  }
  if (!best) return null;

  const title = plainText(best.name).slice(0, 300);
  const ingredients = recipeLines(best.recipeIngredient, 120, 1000);
  const instructions = recipeLines(best.recipeInstructions, 120, 4000);
  const totalTime = duration(best.totalTime) ??
    ((duration(best.prepTime) ?? 0) + (duration(best.cookTime) ?? 0) || null);

  return {
    title,
    ingredients,
    instructions,
    servings: servings(best.recipeYield),
    minutes: totalTime !== null && totalTime <= 14400 ? totalTime : null,
    author: (attribution(best.author) || attribution(best.publisher)).slice(0, 300) || null,
    image: imageUrl(best.image)
  };
}

function findRecipe(root: unknown): Record<string, unknown> | null {
  const pending = [root];
  while (pending.length) {
    const value = pending.pop();
    if (Array.isArray(value)) {
      for (const item of value.slice().reverse()) pending.push(item);
    } else if (isRecord(value)) {
      const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
      if (types.some((type) => typeof type === 'string' && /(?:^|[/#:])Recipe$/i.test(type))) return value;
      pending.push(value.mainEntity, value['@graph']);
    }
  }
  return null;
}

function recipeLines(value: unknown, maxItems: number, maxLength: number): string[] {
  const pending = [value];
  const lines: string[] = [];
  while (pending.length) {
    const item = pending.pop();
    if (Array.isArray(item)) {
      for (const child of item.slice().reverse()) pending.push(child);
    } else if (isRecord(item)) {
      pending.push(item.itemListElement ?? item.steps ?? item.text ?? item.name);
    } else if (typeof item === 'string') {
      for (const line of plainText(item, true).split('\n')) {
        if (!line) continue;
        if (line.length > maxLength || lines.length === maxItems) return [];
        lines.push(line);
      }
    }
  }
  return lines;
}

function plainText(value: unknown, preserveLines = false): string {
  if (typeof value !== 'string') return '';
  const pending = children(parseFragment(value)).reverse();
  const pieces: string[] = [];
  while (pending.length) {
    const node = pending.pop()!;
    if ('value' in node) pieces.push(node.value);
    if ('tagName' in node && ['script', 'style'].includes(node.tagName)) continue;
    if ('tagName' in node && ['br', 'p', 'li', 'div'].includes(node.tagName)) pieces.push('\n');
    for (const child of children(node).reverse()) pending.push(child);
  }
  return preserveLines
    ? pieces.join('').split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).join('\n')
    : pieces.join('').replace(/\s+/g, ' ').trim();
}

function imageUrl(value: unknown): string | null {
  const candidates = Array.isArray(value) ? value : [value];
  for (const candidate of candidates) {
    const url = isRecord(candidate) ? candidate.url ?? candidate.contentUrl : candidate;
    if (typeof url === 'string' && url.trim()) return url.trim();
  }
  return null;
}

function attribution(value: unknown): string {
  return (Array.isArray(value) ? value : [value])
    .map((item) => plainText(isRecord(item) ? item.name : item))
    .filter(Boolean).join(', ');
}

function servings(value: unknown): number | null {
  for (const candidate of Array.isArray(value) ? value : [value]) {
    if (typeof candidate !== 'number' && typeof candidate !== 'string') continue;
    const match = String(candidate).trim().match(/^(?:serves\s+|makes\s+)?(\d+)(?!\d)(?!\s*(?:[-–—/.,]|to\b))/i);
    const count = Number(match?.[1] ?? 0);
    if (count > 0 && count <= 1000) return count;
  }
  return null;
}

function duration(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!match) return null;
  const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = match;
  return Math.ceil(Number(days) * 1440 + Number(hours) * 60 + Number(minutes) + Number(seconds) / 60) || null;
}

function children(node: HtmlNode): HtmlNode[] {
  return 'childNodes' in node ? [...node.childNodes] : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
