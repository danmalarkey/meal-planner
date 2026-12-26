export interface RecipeSource {
  url: string;
  author: string | null;
}

export function getRecipeSource(
  provider: string,
  metadata: Record<string, unknown> | null
): RecipeSource | null {
  if (!metadata) return null;

  const urls = provider === 'mealime'
    ? [metadata['public_url'], metadata['best_url'], metadata['print_url']]
    : [metadata['url']];
  const author = metadata['author'];

  for (const candidate of urls) {
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    try {
      const url = new URL(candidate.trim());
      if (url.protocol === 'https:' && !url.username && !url.password) {
        return {
          url: url.href,
          author: typeof author === 'string' ? author.trim() || null : null
        };
      }
    } catch {
      continue;
    }
  }

  return null;
}
