'use client';

// src/views/TrackOrderPage.tsx
// Order tracking for the customer who placed the order (the server answers
// 404 to anyone else). Shows the 6-stage timeline, the delivery date the
// nursery set, the delivery person's name and mobile, a WhatsApp help button
// and, once delivered, care tips for the plants in the order.
// Updates live when the nursery or the delivery person changes something.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '../context/AuthContext';
import { useAuthModal } from '../context/AuthModalContext';
import { useOrderEvents } from '../context/LiveContext';
import { jsonFetch, ApiError, formatDay, formatDateTime } from '../utils/http';
import { formatPrice } from '../utils/money';
import { careTipsFor } from '../utils/careTips';
import { categoryEmoji } from '../utils/categoryEmoji';
import { ORDER_STATUS } from '../utils/orderStatus';
import { cn } from '../utils/cn';
import { useToast } from '../context/ToastContext';
import { CANCEL_RULE, NON_REFUNDABLE, cancelOrderFlow } from '../utils/cancelOrder';

interface Stage { key: string; label: string; hint: string; done: boolean; current: boolean; at: string | null }
interface Tracking {
  id: number; orderNumber: string; status: string; paymentStatus: string; paymentMethod: string;
  rejectionNote: string | null; total: number; createdAt: string;
  estimatedDelivery: string | null; deliveredAt: string | null;
  deliveryPerson: { name: string; phone: string } | null;
  address: { name: string; line1: string; line2: string | null; city: string; state: string; zip: string; phone: string | null };
  items: { cactusId: number; name: string; quantity: number; unitPrice: number; categoryName: string | null; thumbnailUrl: string | null }[];
  stages: Stage[];
  whatsappUrl: string | null;
  cancellable: boolean;
  cancelledAt: string | null;
}

const STAGE_ICONS: Record<string, string> = {
  confirmed: '🧾', quality_check: '🔍', packed: '📦', out_for_delivery: '🚚', ready_for_pickup: '🏡', delivered: '🏠', care_tips: '🌱',
};

const card = 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5';

export function TrackOrderPage() {
  const { id } = useParams<{ id: string }>();
  const orderId = Number(id);
  const router = useRouter();
  const { isLoggedIn, loading: authLoading } = useAuth();
  const { openModal } = useAuthModal();
  const [data, setData] = useState<Tracking | null>(null);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const { showToast } = useToast();

  const latest = useRef<Tracking | null>(null);

  const load = useCallback(async (live = false) => {
    try {
      const t = await jsonFetch<Tracking>(`/api/orders/${orderId}/tracking`);
      const prev = latest.current;
      // Briefly highlight what changed when an update arrives live
      if (live && prev && (prev.status !== t.status || prev.estimatedDelivery !== t.estimatedDelivery || prev.deliveryPerson?.name !== t.deliveryPerson?.name)) {
        setFlash(true); setTimeout(() => setFlash(false), 2500);
      }
      latest.current = t;
      setData(t);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? 'We could not find this order in your account.' : err instanceof Error ? err.message : 'Could not load the order');
    }
  }, [orderId]);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { openModal('Log in to track your order.', 'login'); return; }
    load();
  }, [authLoading, isLoggedIn, load, openModal]);

  useOrderEvents(() => { if (isLoggedIn) load(true); }, { orderId, fallbackMs: 30_000 });

  if (authLoading || (isLoggedIn && !data && !error)) {
    return <div className="py-24 text-center"><span className="inline-block w-7 h-7 border-2 border-forest-500 border-t-transparent rounded-full animate-spin" /></div>;
  }
  if (!isLoggedIn) {
    return (
      <div className="max-w-md mx-auto text-center py-20">
        <p className="text-5xl mb-4">🔒</p>
        <h1 className="font-display text-2xl text-forest-600 dark:text-white mb-2">Log in to track your order</h1>
        <button onClick={() => openModal('Log in to track your order.', 'login')} className="mt-4 px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700">Log In</button>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="max-w-md mx-auto text-center py-20">
        <p className="text-5xl mb-4">📦</p>
        <h1 className="font-display text-2xl text-forest-600 dark:text-white mb-2">Order not found</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">{error}</p>
        <button onClick={() => router.push('/profile?tab=orders')} className="mt-6 px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700">My Orders</button>
      </div>
    );
  }

  const delivered = data.status === 'delivered';
  const cancelled = data.status === 'cancelled';

  const cancel = async () => {
    setCancelling(true);
    try {
      if (await cancelOrderFlow(data)) { showToast(`Order ${data.orderNumber} cancelled`, 'info'); await load(); }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel the order', 'error');
    } finally {
      setCancelling(false);
    }
  };
  const status = ORDER_STATUS[data.status];
  const categories = [...new Set(data.items.map(i => i.categoryName ?? 'default'))];
  const itemCount = data.items.reduce((n, i) => n + i.quantity, 0);

  return (
    <div className="max-w-5xl mx-auto">
      <button onClick={() => router.push('/profile?tab=orders')} className="text-sm text-forest-600 dark:text-forest-400 font-medium mb-5 hover:underline">← My Orders</button>

      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-3xl text-forest-600 dark:text-white">Track Order</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            <span className="font-mono font-semibold text-gray-700 dark:text-gray-200">{data.orderNumber}</span>
            {' · '}Placed {new Date(data.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            {' · '}{itemCount} item{itemCount === 1 ? '' : 's'} · {formatPrice(data.total)}
          </p>
        </div>
        {status && <span className={cn('px-3 py-1 rounded-full text-xs font-bold', status.cls, flash && 'ring-4 ring-terracotta-300 transition-shadow')}>{status.label}</span>}
      </div>

      {cancelled && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-200">
          ✖ You cancelled this order{data.cancelledAt ? ` on ${new Date(data.cancelledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}. It will not be delivered.
          <span className="block text-xs text-gray-500 dark:text-gray-400 mt-1">{NON_REFUNDABLE}</span>
        </div>
      )}

      {/* Payment notices */}
      {!cancelled && data.paymentStatus === 'awaiting_payment' && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 text-sm text-amber-800 dark:text-amber-200 flex flex-wrap items-center gap-3">
          <span>⏳ This order isn&apos;t paid yet. Tracking starts once payment is done.</span>
          <button onClick={() => router.push(`/order-confirmed?id=${data.id}`)} className="ml-auto px-4 py-2 bg-terracotta-500 hover:bg-terracotta-600 text-white font-bold rounded-lg">Pay now</button>
        </div>
      )}
      {!cancelled && data.paymentStatus === 'pending_verification' && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 text-sm text-amber-800 dark:text-amber-200">
          ⏳ We&apos;re checking your Google Pay payment. Your order is confirmed as soon as it&apos;s verified.
        </div>
      )}
      {data.paymentStatus === 'rejected' && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
          ✕ We couldn&apos;t verify your payment{data.rejectionNote ? `: ${data.rejectionNote}` : '.'} Please contact us on WhatsApp.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* ── Timeline ── */}
        <div className={cn(card, 'lg:col-span-3')}>
          <h2 className="font-semibold text-gray-900 dark:text-white mb-5">Order status</h2>
          <ol className="relative">
            {data.stages.map((s, i) => {
              const last = i === data.stages.length - 1;
              return (
                <li key={s.key} className="relative flex gap-4 pb-7 last:pb-0">
                  {!last && <span className={cn('absolute left-[19px] top-10 bottom-0 w-0.5', data.stages[i + 1].done ? 'bg-forest-500' : 'bg-gray-200 dark:bg-gray-700')} aria-hidden />}
                  <span className={cn(
                    'relative z-10 w-10 h-10 rounded-full flex items-center justify-center text-lg flex-shrink-0 border-2',
                    s.done ? 'bg-forest-600 border-forest-600' : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 grayscale opacity-60',
                    s.current && 'ring-4 ring-forest-200 dark:ring-forest-800',
                  )}>
                    {s.done && !s.current ? <span className="text-white text-base font-bold">✓</span> : STAGE_ICONS[s.key]}
                  </span>
                  <div className="pt-1 min-w-0">
                    <p className={cn('font-semibold', s.done ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500')}>
                      {s.label}
                      {s.current && <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wider text-terracotta-600 dark:text-terracotta-400">Now</span>}
                    </p>
                    <p className={cn('text-sm', s.done ? 'text-gray-500 dark:text-gray-400' : 'text-gray-400 dark:text-gray-600')}>
                      {s.key === 'out_for_delivery' && s.done && data.deliveryPerson ? `On the way with ${data.deliveryPerson.name}.` : s.hint}
                    </p>
                    {s.at && <p className="text-xs text-gray-400 mt-0.5">{formatDateTime(s.at)}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        {/* ── Side cards ── */}
        <div className="lg:col-span-2 flex flex-col gap-5">
          <div className={cn(card, flash && 'ring-2 ring-terracotta-300')}>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{delivered ? 'Delivered' : cancelled ? 'Order status' : 'Estimated delivery'}</p>
            {cancelled ? (
              <p className="font-display text-2xl text-gray-500 dark:text-gray-400">✖ Cancelled</p>
            ) : delivered ? (
              <p className="font-display text-2xl text-forest-600 dark:text-forest-300">🎉 {data.deliveredAt ? new Date(data.deliveredAt).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'Delivered'}</p>
            ) : data.estimatedDelivery ? (
              <p className="font-display text-2xl text-forest-600 dark:text-white">📅 {formatDay(data.estimatedDelivery)}</p>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">We&apos;ll confirm your delivery date soon.</p>
            )}

            {data.deliveryPerson && (
              <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Your delivery partner</p>
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-forest-100 dark:bg-forest-900 flex items-center justify-center text-lg">🧑‍🌾</span>
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 dark:text-white">{data.deliveryPerson.name}</p>
                    <a href={`tel:${data.deliveryPerson.phone.replace(/[^\d+]/g, '')}`} className="text-sm text-forest-600 dark:text-forest-400 hover:underline">📞 {data.deliveryPerson.phone}</a>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800 text-sm text-gray-500 dark:text-gray-400">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Delivering to</p>
              {data.address.name}, {data.address.line1}{data.address.line2 ? `, ${data.address.line2}` : ''}, {data.address.city} {data.address.zip}
            </div>
          </div>

          {/* Cancel */}
          {data.cancellable && (
            <div className={card}>
              <p className="font-semibold text-gray-900 dark:text-white mb-1">Changed your mind?</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">{CANCEL_RULE} {NON_REFUNDABLE}</p>
              <button onClick={cancel} disabled={cancelling}
                className="w-full py-2.5 rounded-xl border-2 border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-60 transition-colors">
                {cancelling ? 'Cancelling…' : 'Cancel order'}
              </button>
            </div>
          )}

          {/* WhatsApp help */}
          <div className={card}>
            <p className="font-semibold text-gray-900 dark:text-white mb-1">Need help with this order?</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">Chat with Pushpayan Nursery. Your order ID {data.orderNumber} is filled in for you.</p>
            {data.whatsappUrl ? (
              <a href={data.whatsappUrl} target="_blank" rel="noopener noreferrer"
                className="w-full py-3 rounded-xl bg-terracotta-500 hover:bg-terracotta-600 text-white font-bold flex items-center justify-center gap-2 transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1s-.5-.1-.7.1-.8 1-1 1.2-.4.2-.7.1a8.2 8.2 0 0 1-2.4-1.5 9 9 0 0 1-1.7-2.1c-.2-.3 0-.5.1-.6l.5-.6.3-.5v-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6a1.1 1.1 0 0 0-.8.4 3.4 3.4 0 0 0-1 2.5 5.9 5.9 0 0 0 1.2 3.1 13.4 13.4 0 0 0 5.2 4.6c.7.3 1.3.5 1.7.6a4.2 4.2 0 0 0 1.9.1 3.2 3.2 0 0 0 2.1-1.5 2.6 2.6 0 0 0 .2-1.5c-.1-.1-.3-.2-.6-.3zM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4a9.8 9.8 0 1 1 8.3 4.6zm8.4-18.2A11.8 11.8 0 0 0 1.8 17.9L.1 24l6.3-1.6a11.8 11.8 0 0 0 5.6 1.4 11.8 11.8 0 0 0 8.4-20.2z"/></svg>
                Chat on WhatsApp
              </a>
            ) : (
              <p className="text-xs text-gray-400">WhatsApp support isn&apos;t set up yet. Email support@pushpayan.com instead.</p>
            )}
          </div>

          {/* Items */}
          <div className={card}>
            <p className="font-semibold text-gray-900 dark:text-white mb-3">Items</p>
            <div className="flex flex-col gap-3">
              {data.items.map(item => (
                <div key={item.cactusId} className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg bg-forest-50 dark:bg-forest-950 flex-shrink-0 overflow-hidden flex items-center justify-center">
                    {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : <span>{categoryEmoji(item.categoryName ?? '')}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{item.name}</p>
                    <p className="text-xs text-gray-400">Qty {item.quantity}</p>
                  </div>
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">{formatPrice(item.unitPrice * item.quantity)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Stage 6: Plant care tips ── */}
      <div className={cn(card, 'mt-5')}>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xl">🌱</span>
          <h2 className="font-semibold text-gray-900 dark:text-white">Plant Care Tips</h2>
        </div>
        {!delivered ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Your care guide unlocks here when your order is delivered.</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-5">
            {categories.map(cat => (
              <div key={cat} className="rounded-xl bg-sage dark:bg-gray-800/60 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-forest-600 dark:text-forest-300 mb-3">{cat === 'default' ? 'General care' : cat}</p>
                <div className="flex flex-col gap-3">
                  {careTipsFor(cat === 'default' ? null : cat).map(t => (
                    <div key={t.title} className="flex gap-3">
                      <span className="text-lg flex-shrink-0">{t.icon}</span>
                      <div>
                        <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t.title}</p>
                        <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">{t.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
