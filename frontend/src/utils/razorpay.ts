// src/utils/razorpay.ts
// Opens Razorpay Checkout (Razorpay's own secure payment window: UPI / Google Pay,
// cards, netbanking, wallets) and confirms the result with our backend.
// Card numbers and UPI PINs never touch Pushpayan's code or servers.

export interface RazorpayParams {
  keyId:           string;
  razorpayOrderId: string;
  amount:          number;   // paise
  currency:        string;
  name:            string;
  description:     string;
  prefill:         { name: string; email: string; contact: string };
}

interface RazorpaySuccess {
  razorpay_order_id:   string;
  razorpay_payment_id: string;
  razorpay_signature:  string;
}

interface RazorpayInstance {
  open(): void;
  on(event: string, cb: (response: unknown) => void): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

/** 'paid' = verified by our server. 'dismissed' = customer closed the window without paying. */
export type PaymentOutcome = 'paid' | 'dismissed';

let scriptPromise: Promise<void> | null = null;

export function loadRazorpay(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Payments can only start in the browser'));
  if (window.Razorpay) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script   = document.createElement('script');
    script.src     = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async   = true;
    script.onload  = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Could not load the payment window. Check your internet connection and try again.'));
    };
    document.body.appendChild(script);
  });
  return scriptPromise;
}

async function verifyPayment(orderId: number, r: RazorpaySuccess) {
  const res = await fetch('/api/payments/razorpay/verify', {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderId,
      razorpayOrderId:   r.razorpay_order_id,
      razorpayPaymentId: r.razorpay_payment_id,
      razorpaySignature: r.razorpay_signature,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
}

/** Open Razorpay Checkout for one Pushpayan order. */
export async function payWithRazorpay(orderId: number, params: RazorpayParams): Promise<PaymentOutcome> {
  await loadRazorpay();
  return new Promise<PaymentOutcome>((resolve, reject) => {
    let paid = false;
    const rzp = new window.Razorpay!({
      key:         params.keyId,
      amount:      params.amount,
      currency:    params.currency,
      order_id:    params.razorpayOrderId,
      name:        params.name,
      description: params.description,
      prefill:     params.prefill,
      image:       `${window.location.origin}/brand/pushpayan-mark.png`, // logo shown in Razorpay's window
      theme:       { color: '#1E4D3B' },
      handler: (response: RazorpaySuccess) => {
        paid = true;
        verifyPayment(orderId, response).then(() => resolve('paid')).catch(() => {
          // Money was taken but our confirmation call failed (e.g. network).
          // Razorpay's webhook will still mark the order paid on the server.
          reject(new Error('Payment received, but we could not confirm it yet. Your order will update within a few minutes.'));
        });
      },
      modal: { ondismiss: () => { if (!paid) resolve('dismissed'); } },
    });
    // On a failed attempt Razorpay shows the reason and lets the customer try
    // again in the same window, so nothing to do here.
    rzp.on('payment.failed', () => {});
    rzp.open();
  });
}

/** Re-open payment for an existing unpaid order (no duplicate order is created). */
export async function payExistingOrder(orderId: number): Promise<PaymentOutcome> {
  const res  = await fetch(`/api/orders/${orderId}/pay`, { method: 'POST', credentials: 'include' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return payWithRazorpay(orderId, body.razorpay as RazorpayParams);
}
