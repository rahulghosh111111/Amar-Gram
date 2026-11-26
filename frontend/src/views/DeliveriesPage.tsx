'use client';

// src/views/DeliveriesPage.tsx
// For delivery staff: the orders assigned to them, with the customer's
// address and mobile, the products, and a "Mark as Delivered" button.
// New assignments appear live; marking delivered updates the customer's
// tracking page and the admin dashboard straight away.

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../context/AuthContext';
import { useAuthModal } from '../context/AuthModalContext';
import { useToast } from '../context/ToastContext';
import { useOrderEvents } from '../context/LiveContext';
import { jsonFetch, formatDay } from '../utils/http';
import { formatPrice } from '../utils/money';
import { categoryEmoji } from '../utils/categoryEmoji';
import { ORDER_STATUS, PAYMENT_STATUS } from '../utils/orderStatus';
import { cn } from '../utils/cn';

interface DeliveryOrder {
  id: number; orderNumber: string; status: string; paymentStatus: string; paymentMethod: string;
  total: number; createdAt: string; estimatedDelivery: string | null; deliveredAt: string | null;
  customerName: string; customerPhone: string | null;
  line1: string; line2: string | null; city: string; state: string; zip: string;
  distanceKm: number | null; mapsUrl: string;
  items: { cactusId: number; name: string; quantity: number; unitPrice: number; categoryName: string | null; thumbnailUrl: string | null }[];
}
interface DeliveryData { person: { name: string; phone: string }; active: DeliveryOrder[]; delivered: DeliveryOrder[] }

const today = () => new Date().toLocaleDateString('en-CA');   // YYYY-MM-DD in local time

export function DeliveriesPage() {
  const router = useRouter();
  const { isLoggedIn, isDelivery, loading: authLoading, refreshUser } = useAuth();
  const { openModal } = useAuthModal();
  const { showToast } = useToast();
  const [data, setData] = useState<DeliveryData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try { setData(await jsonFetch<DeliveryData>('/api/delivery/orders')); setError(''); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load your deliveries'); }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { openModal('Delivery staff: log in with the email the nursery added for you.', 'login'); return; }
    if (isDelivery) load();
    else refreshUser();   // the admin may have just added this person
  }, [authLoading, isLoggedIn, isDelivery, load, openModal, refreshUser]);

  useOrderEvents(() => { if (isDelivery) load(); }, { fallbackMs: 20_000 });

  const markDelivered = async (o: DeliveryOrder) => {
    if (!window.confirm(`Mark ${o.orderNumber} for ${o.customerName} as delivered?`)) return;
    setBusy(o.id);
    try {
      await jsonFetch(`/api/delivery/orders/${o.id}/delivered`, { method: 'POST' });
      showToast(`✅ ${o.orderNumber} marked as delivered`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update the order', 'error');
    } finally {
      setBusy(null);
    }
  };

  if (authLoading) return <div className="py-24 text-center"><span className="inline-block w-7 h-7 border-2 border-forest-500 border-t-transparent rounded-full animate-spin" /></div>;
  if (!isLoggedIn || !isDelivery) {
    return (
      <div className="max-w-md mx-auto text-center py-20">
        <p className="text-5xl mb-4">🚚</p>
        <h1 className="font-display text-2xl text-forest-600 dark:text-white mb-2">Delivery staff only</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          {isLoggedIn
            ? 'This account is not on the delivery staff list. Ask the nursery to add your email, then refresh this page.'
            : 'Log in (or sign in with Google) using the email address the nursery added for you.'}
        </p>
        {isLoggedIn
          ? <button onClick={() => refreshUser()} className="px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700">Check again</button>
          : <button onClick={() => openModal('Delivery staff: log in with the email the nursery added for you.', 'login')} className="px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700">Log In</button>}
        <button onClick={() => router.push('/home')} className="block mx-auto mt-4 text-sm text-gray-400 hover:underline">Back to the shop</button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-3xl text-forest-600 dark:text-white">My Deliveries</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {data ? <>Hi {data.person.name} 👋 · {data.active.length} to deliver</> : 'Loading…'}
          </p>
        </div>
        <button onClick={load} className="px-4 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800">↺ Refresh</button>
      </div>

      {error && <div className="mb-5 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">⚠️ {error}</div>}

      {data && data.active.length === 0 && (
        <div className="text-center py-16 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl">
          <p className="text-5xl mb-3">🌿</p>
          <p className="font-semibold text-gray-700 dark:text-gray-300">No deliveries right now</p>
          <p className="text-sm text-gray-400 mt-1">New orders appear here as soon as the nursery assigns them to you.</p>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {data?.active.map(o => {
          const due = o.estimatedDelivery;
          const late = due && due < today();
          const isToday = due === today();
          return (
            <div key={o.id} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 bg-sage dark:bg-gray-800 border-b border-forest-100 dark:border-gray-700">
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-gray-900 dark:text-white">{o.orderNumber}</span>
                  <span className={cn('px-2 py-0.5 rounded-full text-[11px] font-bold', ORDER_STATUS[o.status]?.cls)}>{ORDER_STATUS[o.status]?.label ?? o.status}</span>
                </div>
                <span className={cn('text-sm font-semibold', late ? 'text-red-600 dark:text-red-400' : isToday ? 'text-terracotta-600 dark:text-terracotta-400' : 'text-gray-600 dark:text-gray-300')}>
                  📅 {due ? `${isToday ? 'Today · ' : late ? 'Overdue · ' : ''}${formatDay(due)}` : 'No date set'}
                </span>
              </div>

              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Customer</p>
                  <p className="font-semibold text-gray-900 dark:text-white">{o.customerName}</p>
                  {o.customerPhone && <a href={`tel:${o.customerPhone.replace(/[^\d+]/g, '')}`} className="text-sm text-forest-600 dark:text-forest-400 hover:underline">📞 {o.customerPhone}</a>}
                  <p className="text-sm text-gray-600 dark:text-gray-300 mt-2 leading-relaxed">
                    {o.line1}{o.line2 ? `, ${o.line2}` : ''}<br />{o.city}, {o.state} {o.zip}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 mt-2">
                    <a href={o.mapsUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-forest-600 dark:text-forest-400 hover:underline">🗺️ Open in Maps</a>
                    {o.distanceKm != null && <span className="text-xs text-gray-400">~{o.distanceKm} km from the nursery</span>}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Products</p>
                  <div className="flex flex-col gap-2">
                    {o.items.map(i => (
                      <div key={i.cactusId} className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-forest-50 dark:bg-forest-950 overflow-hidden flex items-center justify-center flex-shrink-0">
                          {i.thumbnailUrl ? <img src={i.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : <span>{categoryEmoji(i.categoryName ?? '')}</span>}
                        </div>
                        <p className="text-sm text-gray-800 dark:text-gray-200 flex-1">{i.name}</p>
                        <span className="text-sm font-bold text-gray-700 dark:text-gray-300">× {i.quantity}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400 mt-3">
                    Order total {formatPrice(o.total)} · <span className={cn('px-1.5 py-0.5 rounded', PAYMENT_STATUS[o.paymentStatus]?.cls)}>{PAYMENT_STATUS[o.paymentStatus]?.label ?? o.paymentStatus}</span>
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5">
                <button onClick={() => markDelivered(o)} disabled={busy === o.id || o.paymentStatus !== 'paid'}
                  className="w-full py-3.5 rounded-xl bg-forest-600 hover:bg-forest-700 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors">
                  {busy === o.id ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : '✅'} Mark as Delivered
                </button>
                {o.paymentStatus !== 'paid' && <p className="text-xs text-amber-600 dark:text-amber-400 text-center mt-2">Not paid yet. Please call the nursery before delivering.</p>}
              </div>
            </div>
          );
        })}
      </div>

      {data && data.delivered.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">Recently delivered</h2>
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl divide-y divide-gray-100 dark:divide-gray-800">
            {data.delivered.map(o => (
              <div key={o.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="font-mono font-semibold text-gray-800 dark:text-gray-200">{o.orderNumber}</span>
                <span className="text-gray-500 dark:text-gray-400 truncate flex-1">{o.customerName} · {o.city}</span>
                <span className="text-xs text-forest-600 dark:text-forest-400">✓ {o.deliveredAt ? new Date(o.deliveredAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
