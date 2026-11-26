// src/utils/money.ts
// Every price in Pushpayan Nursery is in Indian rupees (INR).
// Use formatPrice() everywhere a price is shown so the format stays consistent:
//   formatPrice(499)     → "₹499"
//   formatPrice(1440)    → "₹1,440"
//   formatPrice(26.18)   → "₹26.18"

const wholeRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});
const withPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export function formatPrice(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return wholeRupees.format(0);
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? wholeRupees.format(rounded) : withPaise.format(rounded);
}
