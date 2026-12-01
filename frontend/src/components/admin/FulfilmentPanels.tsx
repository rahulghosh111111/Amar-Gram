'use client';

// src/components/admin/FulfilmentPanels.tsx
// Admin dashboard sections:
//  • OrdersPanel: every order with counts (today, to verify, to ship …),
//    search, and per order: stage, delivery date and delivery person.
//    Updates live; a toast appears when a new order comes in.
//  • DeliveryStaffPanel: add / remove delivery people (name, email, mobile).

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { useLive, useOrderEvents } from '../../context/LiveContext';
import { jsonFetch, formatDay } from '../../utils/http';
import { formatPrice } from '../../utils/money';
import { categoryEmoji } from '../../utils/categoryEmoji';
import { ADMIN_STAGES, ORDER_STATUS, PAYMENT_STATUS } from '../../utils/orderStatus';
import { cn } from '../../utils/cn';

export interface DeliveryPerson { id: number; name: string; email: string; phone: string; activeOrders: number; hasAccount: boolean }

interface AdminOrder {
  id: number; orderNumber: string; username: string; status: string; paymentStatus: string; paymentMethod: string;
  transactionId: string | null; total: number; createdAt: string; estimatedDelivery: string | null; deliveredAt: string | null;
  distanceKm: number | null; firstName: string; lastName: string; email: string; phone: string | null;
  line1: string; line2: string | null; city: string; state: string; zip: string;
  deliveryPerson: { id: number; name: string; email: string; phone: string } | null;
  items: { cactusId: number; name: string; quantity: number; unitPrice: number; categoryName: string | null; thumbnailUrl: string | null }[];
}
type View = 'today' | 'verify' | 'unpaid' | 'to_ship' | 'delivered' | 'cancelled' | 'all';
interface OrdersResponse { counts: Record<View, number>; orders: AdminOrder[]; page: number; totalPages: number; totalCount: number }

const VIEWS: { key: View; label: string; icon: string; hint: string }[] = [
  { key: 'today',     label: 'Today',          icon: '🛎️', hint: 'Orders placed today' },
  { key: 'verify',    label: 'Check payment',  icon: '🔍', hint: 'Google Pay orders waiting for you to verify the UTR' },
  { key: 'to_ship',   label: 'To deliver',     icon: '📦', hint: 'Paid, not yet delivered' },
  { key: 'delivered', label: 'Delivered',      icon: '✅', hint: 'Delivered orders' },
  { key: 'unpaid',    label: 'Not paid',       icon: '⏳', hint: 'Razorpay orders the customer has not paid' },
  { key: 'cancelled', label: 'Cancelled',      icon: '✖', hint: 'Cancelled by the customer: do not pack or deliver' },
  { key: 'all',       label: 'All orders',     icon: '🧾', hint: 'Every order' },
];

const panel = 'bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden';
const input = 'px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-cream dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500';
const pill = (cls?: string) => cn('inline-block px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap', cls);

// ════════════════════════════════════════════════════════════
//  ORDERS
// ════════════════════════════════════════════════════════════
export function OrdersPanel({ people }: { people: DeliveryPerson[] }) {
  const { showToast } = useToast();
  const { connected } = useLive();
  const [view, setView] = useState<View>('today');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [dates, setDates] = useState<Record<number, string>>({});
  const newest = useRef<number | null>(null);

  const load = useCallback(async (announce = false) => {
    try {
      const qs = new URLSearchParams({ view, page: String(page), limit: '15', ...(query ? { search: query } : {}) });
      const res = await jsonFetch<OrdersResponse>(`/api/admin/orders?${qs}`);
      setData(res);
      setError('');
      // Tell the admin about orders that arrived since the last load
      const all = await jsonFetch<OrdersResponse>('/api/admin/orders?view=all&limit=1');
      const top = all.orders[0]?.id ?? 0;
      if (announce && newest.current != null && top > newest.current) showToast(`🛎️ New order ${all.orders[0].orderNumber}: ${formatPrice(all.orders[0].total)}`, 'info');
      newest.current = Math.max(newest.current ?? 0, top);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load orders');
    }
  }, [view, page, query, showToast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);
  useOrderEvents(() => load(true), { fallbackMs: 60_000 });

  const patch = async (o: AdminOrder, body: Record<string, unknown>, what: string) => {
    setSaving(`${o.id}:${what}`);
    try {
      await jsonFetch(`/api/admin/orders/${o.id}`, { method: 'PATCH', json: body });
      showToast(`${o.orderNumber}: ${what} saved`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save', 'error');
    } finally {
      setSaving(null);
    }
  };

  const counts = data?.counts;

  return (
    <div id="orders" className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-3">
          <span className="text-xl">📦</span>
          <div>
            <h2 className="font-display text-xl text-gray-900 dark:text-white">Orders</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 flex items-center gap-1.5">
              <span className={cn('w-2 h-2 rounded-full', connected ? 'bg-forest-500 animate-pulse' : 'bg-gray-300')} />
              {connected ? 'Live: new orders appear automatically' : 'Refreshes every minute'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="AG-000123, name, phone, city…" className={cn(input, 'w-56')} />
          <button onClick={() => load()} className="px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 rounded-lg text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800">↺</button>
        </div>
      </div>

      {/* Count tiles = filters */}
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2 p-4 border-b border-gray-100 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/30">
        {VIEWS.map(v => (
          <button key={v.key} title={v.hint} onClick={() => { setView(v.key); setPage(1); setOpen(null); }}
            className={cn('rounded-xl px-3 py-2.5 text-left border transition-colors',
              view === v.key ? 'bg-forest-600 border-forest-600 text-white' : 'bg-cream dark:bg-gray-900 border-gray-200 dark:border-gray-700 hover:border-forest-300')}>
            <p className={cn('text-[11px] font-semibold uppercase tracking-wide', view === v.key ? 'text-forest-100' : 'text-gray-400')}>{v.icon} {v.label}</p>
            <p className={cn('font-display text-2xl leading-tight', view === v.key ? 'text-white' : (v.key === 'verify' && (counts?.verify ?? 0) > 0) ? 'text-amber-600' : 'text-gray-900 dark:text-white')}>
              {counts ? counts[v.key] : '–'}
            </p>
          </button>
        ))}
      </div>

      {error && <div className="px-5 py-3 bg-red-50 dark:bg-red-950 text-sm text-red-600 dark:text-red-400">⚠️ {error}</div>}

      {!data ? (
        <div className="py-12 text-center"><span className="inline-block w-6 h-6 border-2 border-forest-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : data.orders.length === 0 ? (
        <div className="py-14 text-center text-sm text-gray-400"><p className="text-4xl mb-2 opacity-40">📭</p>{query ? `No orders match "${query}"` : 'No orders here yet.'}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/60">
              <tr>{['Order', 'Customer', 'Total', 'Payment', 'Stage', 'Delivery', ''].map(h => (
                <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
              ))}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {data.orders.map(o => {
                const expanded = open === o.id;
                const paid = o.paymentStatus === 'paid';
                const cancelled = o.status === 'cancelled';
                const dateValue = dates[o.id] ?? o.estimatedDelivery ?? '';
                return (
                  <Fragment key={o.id}>
                    <tr onClick={() => setOpen(expanded ? null : o.id)} className={cn('cursor-pointer transition-colors', expanded ? 'bg-sage/60 dark:bg-gray-800/60' : 'hover:bg-gray-50 dark:hover:bg-gray-800/40')}>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-semibold text-gray-900 dark:text-white">{o.orderNumber}</p>
                        <p className="text-[11px] text-gray-400">{new Date(o.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-800 dark:text-gray-200 whitespace-nowrap">{o.firstName} {o.lastName}</p>
                        <p className="text-[11px] text-gray-400 whitespace-nowrap">{o.city}{o.distanceKm != null ? ` · ${o.distanceKm} km` : ''} · {o.items.reduce((n, i) => n + i.quantity, 0)} item(s)</p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white whitespace-nowrap">{formatPrice(o.total)}</td>
                      <td className="px-4 py-3">{cancelled && !paid
                        ? <span className="text-xs text-gray-400">—</span>
                        : <span className={pill(PAYMENT_STATUS[o.paymentStatus]?.cls)}>{PAYMENT_STATUS[o.paymentStatus]?.label ?? o.paymentStatus}</span>}</td>
                      <td className="px-4 py-3"><span className={pill(ORDER_STATUS[o.status]?.cls)}>{ORDER_STATUS[o.status]?.label ?? o.status}</span></td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <p className="text-gray-700 dark:text-gray-300">{o.status === 'delivered' && o.deliveredAt ? `✓ ${new Date(o.deliveredAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : o.estimatedDelivery ? `📅 ${formatDay(o.estimatedDelivery, { weekday: undefined, year: undefined })}` : <span className="text-gray-400">No date</span>}</p>
                        <p className="text-gray-400">{o.deliveryPerson ? `🚚 ${o.deliveryPerson.name}` : 'Unassigned'}</p>
                      </td>
                      <td className="px-4 py-3 text-gray-400">{expanded ? '▲' : '▼'}</td>
                    </tr>
                    {expanded && (
                      <tr className="bg-sage/40 dark:bg-gray-800/30">
                        <td colSpan={7} className="px-5 py-5">
                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                            {/* Items */}
                            <div>
                              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Items</p>
                              <div className="flex flex-col gap-2">
                                {o.items.map(i => (
                                  <div key={i.cactusId} className="flex items-center gap-2.5">
                                    <div className="w-9 h-9 rounded-lg bg-forest-50 dark:bg-forest-950 overflow-hidden flex items-center justify-center flex-shrink-0">
                                      {i.thumbnailUrl ? <img src={i.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : <span>{categoryEmoji(i.categoryName ?? '', i.name)}</span>}
                                    </div>
                                    <p className="flex-1 text-gray-800 dark:text-gray-200">{i.name} <span className="text-gray-400">× {i.quantity}</span></p>
                                    <p className="text-gray-600 dark:text-gray-400">{formatPrice(i.unitPrice * i.quantity)}</p>
                                  </div>
                                ))}
                              </div>
                              <p className="text-xs text-gray-400 mt-2">
                                {o.paymentMethod === 'googlepay' ? `Google Pay / UPI${o.transactionId ? ` · UTR ${o.transactionId}` : ''}` : 'Razorpay'}
                              </p>
                            </div>
                            {/* Customer */}
                            <div>
                              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Deliver to</p>
                              <p className="text-gray-800 dark:text-gray-200 font-medium">{o.firstName} {o.lastName}</p>
                              <p className="text-gray-600 dark:text-gray-400 leading-relaxed">{o.line1}{o.line2 ? `, ${o.line2}` : ''}<br />{o.city}, {o.state} {o.zip}</p>
                              <p className="text-gray-600 dark:text-gray-400 mt-1">{o.phone ? <a className="hover:underline" href={`tel:${o.phone.replace(/[^\d+]/g, '')}`}>📞 {o.phone}</a> : 'No phone'} · {o.email}</p>
                              {o.distanceKm != null && <p className="text-xs text-gray-400 mt-1">About {o.distanceKm} km from the shop</p>}
                            </div>
                            {/* Controls */}
                            {cancelled ? (
                              <div className="rounded-xl bg-gray-100 dark:bg-gray-800 p-4 text-sm text-gray-600 dark:text-gray-300" onClick={e => e.stopPropagation()}>
                                ✖ The customer cancelled this order. Do not pack or deliver it.
                                {paid && <span className="block text-xs text-gray-500 mt-1">It was paid. Products are non-refundable.</span>}
                              </div>
                            ) : (
                            <div className="flex flex-col gap-3" onClick={e => e.stopPropagation()}>
                              <label className="flex flex-col gap-1">
                                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Stage</span>
                                <select value={['pending', 'payment_failed'].includes(o.status) ? '' : o.status} disabled={!paid || saving !== null}
                                  onChange={e => { if (e.target.value === 'delivered' && !window.confirm(`Mark ${o.orderNumber} as delivered?`)) return; patch(o, { status: e.target.value }, 'stage'); }}
                                  className={cn(input, 'disabled:opacity-60')}>
                                  {!paid && <option value="">Waiting for payment</option>}
                                  {ADMIN_STAGES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                                </select>
                              </label>
                              <div className="flex flex-col gap-1">
                                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Estimated delivery date</span>
                                <div className="flex gap-2">
                                  <input type="date" value={dateValue} onChange={e => setDates(d => ({ ...d, [o.id]: e.target.value }))} className={cn(input, 'flex-1')} />
                                  <button disabled={saving !== null || dateValue === (o.estimatedDelivery ?? '')}
                                    onClick={() => patch(o, { estimatedDelivery: dateValue || null }, 'delivery date')}
                                    className="px-3 py-2 bg-forest-600 hover:bg-forest-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg">Save</button>
                                </div>
                                <span className="text-[11px] text-gray-400">The customer sees the change straight away.</span>
                              </div>
                              <label className="flex flex-col gap-1">
                                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Delivery person</span>
                                <select value={o.deliveryPerson?.id ?? ''} disabled={saving !== null}
                                  onChange={e => patch(o, { deliveryPersonId: e.target.value ? Number(e.target.value) : null }, e.target.value ? 'delivery person' : 'removal')}
                                  className={input}>
                                  <option value="">— Not assigned —</option>
                                  {people.map(p => <option key={p.id} value={p.id}>{p.name} · {p.phone}</option>)}
                                </select>
                                {people.length === 0 && <span className="text-[11px] text-amber-600">Add delivery staff in the section below first.</span>}
                              </label>
                              {saving?.startsWith(`${o.id}:`) && <p className="text-xs text-gray-400">Saving…</p>}
                            </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 dark:border-gray-800 text-sm">
          <span className="text-gray-400">{data.totalCount} orders · page {data.page} of {data.totalPages}</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg disabled:opacity-40">← Prev</button>
            <button disabled={page >= data.totalPages} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg disabled:opacity-40">Next →</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
//  DELIVERY STAFF
// ════════════════════════════════════════════════════════════
export function DeliveryStaffPanel({ people, reload }: { people: DeliveryPerson[]; reload: () => Promise<void> }) {
  const { showToast } = useToast();
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) return setError('Enter the name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError('Enter a valid email address');
    if (!/^\+?[\d\s-]{10,16}$/.test(form.phone.trim())) return setError('Enter a valid mobile number');
    setSaving(true);
    try {
      await jsonFetch('/api/admin/delivery-people', { method: 'POST', json: form });
      showToast(`${form.name.trim()} added to delivery staff 🚚`);
      setForm({ name: '', email: '', phone: '' });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: DeliveryPerson) => {
    const note = p.activeOrders > 0 ? ` Their ${p.activeOrders} open order(s) will become unassigned.` : '';
    if (!window.confirm(`Remove ${p.name} from delivery staff?${note}`)) return;
    try {
      await jsonFetch(`/api/admin/delivery-people/${p.id}`, { method: 'DELETE' });
      showToast(`${p.name} removed`, 'info');
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove', 'error');
    }
  };

  return (
    <div className={panel}>
      <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 dark:border-gray-800">
        <span className="text-xl">🚚</span>
        <div>
          <h2 className="font-display text-xl text-gray-900 dark:text-white">Delivery Staff</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">They sign in with this email (Google, or Gmail + password) to see their deliveries. Customers only see the name and mobile.</p>
        </div>
      </div>

      <form onSubmit={add} className="grid grid-cols-1 md:grid-cols-[1fr_1.3fr_1fr_auto] gap-2 p-4 border-b border-gray-100 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/30">
        <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Name" className={input} />
        <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="Email (admin only)" className={input} />
        <input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="Mobile, e.g. +91 98765 43210" className={input} />
        <button type="submit" disabled={saving} className="px-4 py-2 bg-forest-600 hover:bg-forest-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg whitespace-nowrap">+ Add</button>
        {error && <p className="md:col-span-4 text-xs text-red-500">{error}</p>}
      </form>

      {people.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-400">No delivery staff yet. Add someone above, then assign orders to them.</p>
      ) : (
        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {people.map(p => (
            <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <span className="w-9 h-9 rounded-full bg-forest-100 dark:bg-forest-900 flex items-center justify-center">🧑‍🌾</span>
              <div className="min-w-[140px]">
                <p className="font-semibold text-gray-900 dark:text-white">{p.name}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{p.phone}</p>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 flex-1 break-all">{p.email}</p>
              <span className={pill(p.hasAccount ? 'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300' : 'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300')}
                title={p.hasAccount ? 'They have signed in with this email' : 'Ask them to sign up / sign in with this email'}>
                {p.hasAccount ? '✓ Can sign in' : 'Not signed up yet'}
              </span>
              <span className="text-xs text-gray-400 w-24">{p.activeOrders} open order{p.activeOrders === 1 ? '' : 's'}</span>
              <button onClick={() => remove(p)} className="px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg text-gray-500 hover:text-red-600 hover:border-red-300 hover:bg-red-50 dark:hover:bg-red-950">Remove</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
