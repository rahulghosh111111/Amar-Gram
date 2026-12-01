// Helpers for the grocery fields from the inventory sheet (pack size, stock,
// MFD and expiry dates).

/** Below this many units the shop shows "Only N left". */
export const LOW_STOCK = 10;
/** Products expiring within this many days get a "Use soon" warning. */
export const EXPIRY_SOON_DAYS = 7;

/** Whole days from today until a YYYY-MM-DD date (negative = in the past). */
export function daysUntil(date?: string | null): number | null {
  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  const target = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

/** "27 Nov 2026" */
export function formatDate(date?: string | null): string {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export type ExpiryState = 'expired' | 'soon' | 'ok' | null;

export function expiryState(date?: string | null): ExpiryState {
  const days = daysUntil(date);
  if (days == null) return null;
  if (days < 0) return 'expired';
  if (days <= EXPIRY_SOON_DAYS) return 'soon';
  return 'ok';
}

/** Can this product be bought right now? (in stock, has units left, not expired) */
export function isAvailable(p: { inStock?: boolean; stockQty?: number | null; expiryDate?: string | null }): boolean {
  return p.inStock !== false && p.stockQty !== 0 && expiryState(p.expiryDate) !== 'expired';
}
