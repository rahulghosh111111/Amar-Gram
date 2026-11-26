// Picture shown for a product that has no photos yet, by category.
// The mobile app uses the same list (src/lib/categoryEmoji.ts there).
const CATEGORY_EMOJI: Record<string, string> = {
  'Flowering & Ornamental Plants': '🌺',
  'Fruit & Timber Saplings':       '🌳',
  'Indoor & Air-Purifying Plants': '🪴',
  'Pots & Planters':               '🏺',
  'Gardening Supplies':            '🌾',
};

export function categoryEmoji(category?: string | null): string {
  return (category && CATEGORY_EMOJI[category]) || '🪴';
}
