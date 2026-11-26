// src/utils/recentlyViewed.ts
// Products this browser looked at recently (kept in localStorage, newest first).
import type { CactusDetail, CactusListItem } from '../types';

const KEY = 'pushpayan_recently_viewed';
const MAX = 12;

export function readRecent(): CactusListItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Remember this product and return the list as it was before (newest first). */
export function rememberViewed(p: CactusDetail): CactusListItem[] {
  const before = readRecent();
  const item: CactusListItem = {
    id: p.id, name: p.name, description: p.description, categoryName: p.categoryName, categoryId: p.categoryId,
    basePrice: Number(p.basePrice), hasAuction: !!p.auction, inStock: p.inStock !== false,
    thumbnailUrl: p.media.find(m => m.type === 'Image')?.url ?? null,
    rating: p.rating, ratingCount: p.ratingCount,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify([item, ...before.filter(x => x.id !== p.id)].slice(0, MAX)));
  } catch { /* private mode / storage full: just don't remember */ }
  return before;
}
