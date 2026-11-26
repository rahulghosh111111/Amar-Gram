// src/utils/orderStatus.ts
// Names and colours for order stages, shared by the customer, admin and
// delivery pages.

export const ORDER_STATUS: Record<string, { label: string; cls: string }> = {
  pending:          { label: 'Pending',               cls: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300' },
  payment_failed:   { label: 'Payment Failed',        cls: 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300' },
  confirmed:        { label: 'Confirmed',             cls: 'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300' },
  quality_check:    { label: 'Quality Check',         cls: 'bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300' },
  packed:           { label: 'Packed',                cls: 'bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300' },
  out_for_delivery: { label: 'Out for Delivery',      cls: 'bg-terracotta-100 dark:bg-terracotta-900 text-terracotta-800 dark:text-terracotta-100' },
  ready_for_pickup: { label: 'Ready for Pickup',      cls: 'bg-terracotta-100 dark:bg-terracotta-900 text-terracotta-800 dark:text-terracotta-100' },
  delivered:        { label: 'Delivered',             cls: 'bg-forest-600 text-white' },
  cancelled:        { label: 'Cancelled',             cls: 'bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 line-through decoration-1' },
};

export const PAYMENT_STATUS: Record<string, { label: string; cls: string }> = {
  paid:                 { label: 'Paid',                 cls: 'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300' },
  pending_verification: { label: 'Check payment',        cls: 'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300' },
  awaiting_payment:     { label: 'Not paid yet',         cls: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300' },
  rejected:             { label: 'Payment rejected',     cls: 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300' },
  cancelled:            { label: 'Cancelled',            cls: 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400' },
};

/** The stages an admin can move an order to, in order. */
export const ADMIN_STAGES: { value: string; label: string }[] = [
  { value: 'confirmed',        label: '1 · Order Confirmed' },
  { value: 'quality_check',    label: '2 · Nursery Quality Check' },
  { value: 'packed',           label: '3 · Safely Packed' },
  { value: 'out_for_delivery', label: '4 · Out for Delivery' },
  { value: 'ready_for_pickup', label: '4 · Ready for Pickup' },
  { value: 'delivered',        label: '5 · Delivered' },
];

export const statusLabel = (s: string) => ORDER_STATUS[s]?.label ?? s.replace(/_/g, ' ');
