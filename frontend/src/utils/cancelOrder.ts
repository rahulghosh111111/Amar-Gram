// src/utils/cancelOrder.ts
// The customer's "Cancel order" flow: a clear warning (products are
// non-refundable), then POST /api/orders/:id/cancel. Orders can be cancelled
// until they leave the nursery (Out for Delivery / Ready for Pickup).
import { jsonFetch } from './http';

export const NON_REFUNDABLE = 'All Pushpayan products are non-refundable.';
export const CANCEL_RULE = 'You can cancel an order until it leaves the nursery.';

/** Asks for confirmation, then cancels. Returns true when the order was cancelled. */
export async function cancelOrderFlow(order: { id: number; orderNumber: string; paymentStatus: string }) {
  const paid = order.paymentStatus === 'paid' || order.paymentStatus === 'pending_verification';
  const ok = window.confirm(
    `Cancel order ${order.orderNumber}?\n\n${NON_REFUNDABLE}` +
    (paid ? ' The amount you have paid will not be refunded.' : ''),
  );
  if (!ok) return false;
  await jsonFetch(`/api/orders/${order.id}/cancel`, { method: 'POST' });
  return true;
}
