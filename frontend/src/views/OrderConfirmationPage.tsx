'use client';

// src/views/OrderConfirmationPage.tsx
import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { formatPrice } from '@/utils/money';
import { payExistingOrder } from '@/utils/razorpay';
import { useToast } from '@/context/ToastContext';

interface OrderState {
  orderNumber: string;
  paymentStatus: string;
  items:       Array<{ id: number; name: string; price: number; quantity: number; thumbnailUrl: string | null }>;
  total:       number;
  address:     { firstName: string; lastName: string; line1: string; city: string; state: string; zip: string; country: string; email: string };
  method:      string;
}

// ── Tiny CSS confetti (no external lib) ──────────────────────
function Confetti() {
  const COLORS = ['#2d7425','#c8a84b','#ef4444','#3b82f6','#a855f7','#f97316'];
  const pieces = Array.from({ length: 48 }, (_, i) => ({
    id: i,
    color: COLORS[i % COLORS.length],
    left:  `${Math.random() * 100}%`,
    delay: `${Math.random() * 1.5}s`,
    size:  `${6 + Math.random() * 8}px`,
    dur:   `${1.8 + Math.random() * 1.2}s`,
    rotate:`${Math.random() * 360}deg`,
  }));

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 h-screen overflow-hidden z-50">
      <style>{`
        @keyframes confettiFall {
          0%   { transform: translateY(-20px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(100vh)  rotate(720deg); opacity: 0; }
        }
      `}</style>
      {pieces.map(p => (
        <div
          key={p.id}
          style={{
            position: 'absolute',
            left: p.left,
            top: '-10px',
            width: p.size,
            height: p.size,
            background: p.color,
            borderRadius: '2px',
            animation: `confettiFall ${p.dur} ${p.delay} ease-in forwards`,
            transform: `rotate(${p.rotate})`,
          }}
        />
      ))}
    </div>
  );
}

const METHOD_LABELS: Record<string, string> = {
  razorpay:  'Razorpay (UPI / card / netbanking)',
  googlepay: 'Google Pay (manual UPI)',
  card:      'Credit / Debit Card',
  paypal:    'PayPal',
  applepay:  'Apple Pay',
};

export function OrderConfirmationPage() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const orderId      = Number(searchParams?.get('id'));
  const { showToast } = useToast();

  // The order is loaded from the server (GET /api/orders/:id) instead of being
  // passed in memory, so this page still works after a refresh.
  const [order,   setOrder]   = useState<OrderState | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying,  setPaying]  = useState(false);

  const loadOrder = useCallback(async () => {
    if (!Number.isInteger(orderId) || orderId < 1) { setLoading(false); return; }
    try {
      const res  = await fetch(`/api/orders/${orderId}`, { credentials: 'include' });
      const data = res.ok ? await res.json() : null;
      if (!data) return;
      setOrder({
        orderNumber:   data.orderNumber,
        paymentStatus: data.paymentStatus,
        total:         data.total,
        method:        data.paymentMethod,
        address:       data.address,
        items: (data.items ?? []).map((i: { cactusId: number; name: string; unitPrice: number; quantity: number; thumbnailUrl: string | null }) => ({
          id: i.cactusId, name: i.name, price: i.unitPrice, quantity: i.quantity, thumbnailUrl: i.thumbnailUrl,
        })),
      });
    } catch { /* shows "No order found" */ }
    finally { setLoading(false); }
  }, [orderId]);

  useEffect(() => { loadOrder(); }, [loadOrder]);

  // Customer closed the Razorpay window earlier: let them finish paying
  const handlePayNow = async () => {
    setPaying(true);
    try {
      const outcome = await payExistingOrder(orderId);
      if (outcome === 'paid') showToast('Payment successful! Thank you 🧺');
      await loadOrder();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment failed', 'error');
      await loadOrder();
    } finally {
      setPaying(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20 text-gray-400">
        <span className="inline-block w-6 h-6 border-2 border-forest-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Fallback if navigated here directly or the order isn't yours
  if (!order) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <p className="text-5xl mb-4">🧺</p>
        <p className="font-display text-2xl text-gray-700 dark:text-gray-300 mb-2">No order found</p>
        <p className="text-gray-400 mb-6 text-sm">It looks like you arrived here directly.</p>
        <button onClick={() => router.push('/home')} className="px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700 transition-colors">
          Back to Home
        </button>
      </div>
    );
  }

  const estimatedDelivery = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
    .toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric' });
  const awaitingPayment = order.paymentStatus === 'awaiting_payment';
  const isPaid          = order.paymentStatus === 'paid';

  return (
    <>
      {isPaid && <Confetti />}

      <div className="max-w-2xl mx-auto">

        {/* Hero */}
        <div className="text-center mb-8">
          <div className="w-20 h-20 bg-forest-100 dark:bg-forest-900 rounded-full flex items-center justify-center text-4xl mx-auto mb-4 shadow-inner">
            {awaitingPayment ? '💳' : '🧺'}
          </div>
          <h1 className="font-display text-4xl text-forest-600 dark:text-white mb-2">
            {awaitingPayment ? 'Complete Your Payment' : isPaid ? 'Order Confirmed!' : 'Order Received'}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 leading-relaxed max-w-sm mx-auto">
            {awaitingPayment ? (
              <>Your order is saved, <strong className="text-gray-700 dark:text-gray-200">{order.address.firstName}</strong>, but it
                hasn&apos;t been paid yet. It ships once payment is complete.</>
            ) : (
              <>Thank you, <strong className="text-gray-700 dark:text-gray-200">{order.address.firstName}</strong>!
                Your groceries are being checked and packed and will be on their way soon.</>
            )}
          </p>
        </div>

        {awaitingPayment && (
          <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-xl px-5 py-4 mb-5 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <p className="text-sm text-amber-800 dark:text-amber-300">
              ⏳ <strong>Payment not completed.</strong> Pay securely with UPI, card, netbanking or wallet.
            </p>
            <button onClick={handlePayNow} disabled={paying}
              className="px-5 py-2.5 bg-terracotta-500 hover:bg-terracotta-600 disabled:opacity-60 text-white rounded-lg font-bold text-sm whitespace-nowrap flex items-center gap-2 justify-center">
              {paying
                ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Opening…</>
                : `Pay ${formatPrice(order.total)} now`}
            </button>
          </div>
        )}

        {order.paymentStatus === 'pending_verification' && (
          <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-xl px-5 py-4 mb-5 text-sm text-amber-800 dark:text-amber-300">
            ⏳ <strong>Payment pending verification.</strong> We&apos;ll confirm your Google Pay transfer shortly
            and ship your order once it&apos;s approved. You can track it under My Orders.
          </div>
        )}

        {/* Order number banner */}
        <div className="bg-forest-50 dark:bg-forest-950 border border-forest-200 dark:border-forest-800 rounded-xl px-6 py-4 flex items-center justify-between mb-5">
          <div>
            <p className="text-xs font-semibold text-forest-500 dark:text-forest-400 uppercase tracking-widest mb-0.5">Order Number</p>
            <p className="font-display text-2xl text-forest-700 dark:text-forest-300">{order.orderNumber}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-0.5">Contact email</p>
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{order.address.email}</p>
          </div>
        </div>

        {/* What happens next */}
        <div className="bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 mb-5">
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">What happens next?</p>
          <div className="flex flex-col gap-4">
            {[
              { icon: '📧', title: 'Order updates',        desc: `We'll contact you at ${order.address.email} about this order.` },
              { icon: '📦', title: 'Packing & dispatch',   desc: 'Your order is being prepared with care — typically 1–2 business days.' },
              { icon: '🚚', title: 'Estimated delivery',   desc: `Expected by ${estimatedDelivery}` },
              { icon: '🧺', title: 'Unpack & enjoy!',      desc: 'Put chilled and frozen items away first. Storage tips are on your order page.' },
            ].map(({ icon, title, desc }, i, arr) => (
              <div key={title} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className="w-9 h-9 rounded-full bg-forest-50 dark:bg-forest-950 flex items-center justify-center text-lg flex-shrink-0">
                    {icon}
                  </div>
                  {i < arr.length - 1 && <div className="w-0.5 flex-1 bg-gray-100 dark:bg-gray-800 mt-1" />}
                </div>
                <div className="pb-4">
                  <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">{title}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5 leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Items ordered */}
        <div className="bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 mb-5">
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Items Ordered</p>
          <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="w-10 h-10 rounded-lg bg-forest-50 dark:bg-forest-950 flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {item.thumbnailUrl
                    ? <img src={item.thumbnailUrl} alt={item.name} className="w-full h-full object-cover rounded-lg" />
                    : <span className="text-lg">🛒</span>
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{item.name}</p>
                  <p className="text-xs text-gray-400">Qty: {item.quantity}</p>
                </div>
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                  {formatPrice((item.price * item.quantity))}
                </p>
              </div>
            ))}
          </div>

          {/* Total row */}
          <div className="border-t border-gray-100 dark:border-gray-800 pt-3 mt-1 flex items-center justify-between">
            <span className="text-sm font-bold text-gray-900 dark:text-white">
              {isPaid ? 'Total Paid' : 'Total Due'}
            </span>
            <span className="font-bold text-lg text-gray-900 dark:text-white">{formatPrice(order.total)}</span>
          </div>
        </div>

        {/* Delivery + payment summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          <div className="bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">📍 Deliver To</p>
            <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
              {order.address.firstName} {order.address.lastName}<br />
              {order.address.line1}<br />
              {order.address.city}, {order.address.state} {order.address.zip}
            </p>
          </div>
          <div className="bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">💳 Payment</p>
            <p className="text-sm text-gray-700 dark:text-gray-300">{METHOD_LABELS[order.method] ?? order.method}</p>
            <p className="text-xs text-gray-400 mt-1">
              {({ paid: 'Paid ✓', awaiting_payment: 'Not paid yet', pending_verification: 'Awaiting verification', rejected: 'Payment rejected' } as Record<string, string>)[order.paymentStatus] ?? order.paymentStatus}
            </p>
          </div>
        </div>

        {/* CTA buttons */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={() => router.push('/home')}
            className="px-8 py-3 bg-forest-600 hover:bg-forest-700 text-white rounded-xl font-semibold transition-colors"
          >
            Continue Shopping
          </button>
          <button
            onClick={() => router.push(`/track/${orderId}`)}
            className="px-8 py-3 border-2 border-forest-600 text-forest-700 dark:text-forest-300 rounded-xl font-semibold hover:bg-forest-50 dark:hover:bg-forest-950 transition-colors"
          >
            📍 Track Order
          </button>
          <button
            onClick={() => router.push('/profile?tab=orders')}
            className="px-8 py-3 border-2 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 rounded-xl font-semibold hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            View My Orders
          </button>
        </div>

        {/* Support note */}
        <p className="text-center text-xs text-gray-400 dark:text-gray-500 mt-8">
          Questions about your order? Email{' '}
          <a href="mailto:support@amargram.com" className="text-forest-600 dark:text-forest-400 hover:underline">
            support@amargram.com
          </a>{' '}
          with your order number.
        </p>
      </div>
    </>
  );
}
