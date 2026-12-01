'use client';

// src/views/SellerDashboardPage.tsx
// For approved sellers: their products (add / edit / delete; every change is
// reviewed by Amar Gram before customers see it), the orders that contain
// their products (mark packed), earnings and payouts, and their shop details.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../context/AuthContext';
import { useAuthModal } from '../context/AuthModalContext';
import { useToast } from '../context/ToastContext';
import { useCategories } from '../hooks/useCategories';
import { jsonFetch, formatDateTime } from '../utils/http';
import { formatPrice } from '../utils/money';
import { categoryEmoji } from '../utils/categoryEmoji';
import { formatDate, expiryState } from '../utils/grocery';
import { ORDER_STATUS } from '../utils/orderStatus';
import { REVIEW_STATUS, SELLER_STATUS, pct, type Seller } from '../utils/seller';
import { cn } from '../utils/cn';
import { AdvertiseTab } from '../components/seller/AdvertiseTab';

interface SellerProduct {
  id: number; name: string; nameBn: string | null; description: string | null; basePrice: number;
  categoryId: number; categoryName: string; packSize: string | null; stockQty: number | null; sku: string | null;
  inStock: boolean; mfdDate: string | null; expiryDate: string | null;
  reviewStatus: 'pending' | 'approved' | 'rejected'; reviewNote: string | null; thumbnailUrl: string | null;
}
interface SellerOrderItem {
  id: number; orderId: number; orderNumber: string; orderedAt: string; status: string; paymentStatus: string;
  name: string; packSize: string | null; quantity: number; unitPrice: number; commission: number; earning: number;
  readyAt: string | null; payoutId: number | null;
}
interface Earnings {
  totalSales: number; totalCommission: number; due: number; pending: number; paidOut: number; commissionRate: number;
  payouts: { id: number; amount: number; reference: string; note: string | null; paidAt: string }[];
}

type Tab = 'products' | 'orders' | 'earnings' | 'ads' | 'shop';
const input = 'w-full px-3 py-2.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-cream dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500';
const card  = 'rounded-2xl border border-gray-200 dark:border-gray-700 bg-cream dark:bg-gray-900';

const EMPTY_PRODUCT = { name: '', nameBn: '', categoryId: '', basePrice: '', packSize: '', stockQty: '', sku: '', mfdDate: '', expiryDate: '', description: '' };
type ProductForm = typeof EMPTY_PRODUCT;

export function SellerDashboardPage() {
  const { isLoggedIn, loading: authLoading, user } = useAuth();
  const { openModal } = useAuthModal();
  const [tab, setTab] = useState<Tab>('products');
  const [seller, setSeller] = useState<Seller | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { setLoading(false); return; }
    jsonFetch<{ seller: Seller | null }>('/api/seller/me').then(r => setSeller(r.seller)).catch(() => {}).finally(() => setLoading(false));
  }, [isLoggedIn, authLoading, user?.sellerStatus]);

  if (loading || authLoading) return <div className="max-w-6xl mx-auto py-20 text-center text-gray-400">Loading…</div>;
  if (!isLoggedIn) return (
    <Gate icon="🔒" title="Log in to your seller account">
      <button onClick={() => openModal('Log in to open your Seller Dashboard.', 'login')} className="px-6 py-3 bg-forest-600 text-white rounded-xl font-semibold">Log in</button>
    </Gate>
  );
  if (!seller || seller.status !== 'approved') return (
    <Gate icon="🏪" title={seller ? `Your seller account is ${SELLER_STATUS[seller.status].label.toLowerCase()}` : 'You are not a seller yet'}>
      {seller?.statusNote && <p className="text-sm text-red-600 mb-4">Reason: {seller.statusNote}</p>}
      <Link href="/sell" className="px-6 py-3 bg-forest-600 text-white rounded-xl font-semibold inline-block">{seller ? 'See my application' : 'Apply to sell on Amar Gram'}</Link>
    </Gate>
  );

  const TABS: { key: Tab; label: string }[] = [
    { key: 'products', label: '🧺 Products' }, { key: 'orders', label: '📦 Orders' },
    { key: 'earnings', label: '💸 Earnings' }, { key: 'ads', label: '📣 Advertise' }, { key: 'shop', label: '🏪 Shop details' },
  ];

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-3xl text-forest-600 dark:text-white">{seller.shopName}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Seller Dashboard · commission {pct(seller.commissionRate)} per sale</p>
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto mb-6">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={cn('px-4 py-2 rounded-full text-sm font-semibold border whitespace-nowrap',
              tab === t.key ? 'bg-forest-600 border-forest-600 text-white' : 'bg-cream dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300')}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'products' && <ProductsTab />}
      {tab === 'orders'   && <OrdersTab />}
      {tab === 'earnings' && <EarningsTab />}
      {tab === 'ads'      && <AdvertiseTab />}
      {tab === 'shop'     && <ShopTab seller={seller} onSaved={setSeller} />}
    </div>
  );
}

function Gate({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="max-w-md mx-auto py-20 text-center">
      <p className="text-5xl mb-3">{icon}</p>
      <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-4">{title}</h1>
      {children}
    </div>
  );
}

// ── Products ─────────────────────────────────────────────────────────────────
function ProductsTab() {
  const { showToast } = useToast();
  const { categories } = useCategories();
  const [items, setItems] = useState<SellerProduct[] | null>(null);
  const [editing, setEditing] = useState<SellerProduct | 'new' | null>(null);
  const load = useCallback(() => jsonFetch<SellerProduct[]>('/api/seller/products').then(setItems).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);

  const remove = async (p: SellerProduct) => {
    if (!window.confirm(`Delete "${p.name}"?`)) return;
    try {
      const r = await jsonFetch<{ archived?: boolean }>(`/api/cactus/${p.id}`, { method: 'DELETE' });
      showToast(r.archived ? `"${p.name}" is in past orders, so it was hidden instead.` : `"${p.name}" deleted.`);
      load();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Delete failed', 'error'); }
  };

  return (
    <div className={card}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
        <h2 className="font-bold text-gray-900 dark:text-white">My products {items && <span className="text-gray-400 font-normal">({items.length})</span>}</h2>
        <button onClick={() => setEditing('new')} className="px-4 py-2 rounded-xl bg-forest-600 hover:bg-forest-700 text-white text-sm font-semibold">+ Add product</button>
      </div>
      <p className="px-5 py-3 text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/40">
        New products and every edit are checked by Amar Gram before customers see them (usually within a day).
      </p>
      {!items ? <p className="p-8 text-center text-gray-400">Loading…</p> : items.length === 0 ? (
        <p className="p-10 text-center text-gray-400">No products yet. Add your first one!</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {items.map(p => {
            const exp = expiryState(p.expiryDate);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-sage dark:bg-gray-800 flex items-center justify-center text-2xl flex-shrink-0">
                  {p.thumbnailUrl ? <img src={p.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : categoryEmoji(p.categoryName, p.name)}
                </div>
                <div className="flex-1 min-w-[180px]">
                  <p className="font-semibold text-gray-900 dark:text-white">{p.name} {p.packSize && <span className="text-xs font-normal text-gray-400">{p.packSize}</span>}</p>
                  <p className="text-xs text-gray-500">{p.categoryName}{p.sku && ` · ${p.sku}`}{p.expiryDate && <span className={cn(exp === 'expired' && 'text-red-600 font-bold', exp === 'soon' && 'text-amber-600 font-bold')}> · exp {formatDate(p.expiryDate)}</span>}</p>
                  {p.reviewStatus === 'rejected' && p.reviewNote && <p className="text-xs text-red-600 mt-0.5">Rejected: {p.reviewNote}. Edit it to send it again.</p>}
                </div>
                <span className="font-bold text-terracotta-600 dark:text-terracotta-400 w-20 text-right">{formatPrice(p.basePrice)}</span>
                <span className={cn('text-xs font-semibold w-16 text-right', p.stockQty === 0 ? 'text-red-600' : 'text-gray-600 dark:text-gray-300')}>{p.stockQty ?? '—'} in stock</span>
                <span className={cn('text-[11px] font-bold px-2 py-1 rounded-full', REVIEW_STATUS[p.reviewStatus].cls)}>{REVIEW_STATUS[p.reviewStatus].label}</span>
                <div className="flex gap-1.5">
                  <Link href={`/product/${p.id}`} className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700">View</Link>
                  <button onClick={() => setEditing(p)} className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700">Edit</button>
                  <button onClick={() => remove(p)} className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 text-red-600">Delete</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <ProductModal product={editing === 'new' ? null : editing} categories={categories}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
    </div>
  );
}

function ProductModal({ product, categories, onClose, onSaved }: {
  product: SellerProduct | null; categories: { id: number; name: string }[]; onClose: () => void; onSaved: () => void;
}) {
  const { showToast } = useToast();
  const [form, setForm] = useState<ProductForm>(product ? {
    name: product.name, nameBn: product.nameBn ?? '', categoryId: String(product.categoryId), basePrice: String(product.basePrice),
    packSize: product.packSize ?? '', stockQty: product.stockQty == null ? '' : String(product.stockQty), sku: product.sku ?? '',
    mfdDate: product.mfdDate ?? '', expiryDate: product.expiryDate ?? '', description: product.description ?? '',
  } : EMPTY_PRODUCT);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof ProductForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.categoryId || !(Number(form.basePrice) >= 0) || form.basePrice === '') { setError('Name, category and price are required.'); return; }
    setSaving(true); setError('');
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v.trim()));
      files.forEach(f => fd.append('images', f));
      const res = await fetch(product ? `/api/cactus/${product.id}` : '/api/cactus', { method: product ? 'PUT' : 'POST', body: fd, credentials: 'include' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      showToast(product ? 'Saved. It will be live again after review.' : 'Product added. It will be live after review. 🧺');
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Save failed'); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-[150] bg-black/50 flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <form onSubmit={save} className="bg-cream dark:bg-gray-900 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">{product ? `Edit "${product.name}"` : 'Add a product'}</h2>
          <button type="button" onClick={onClose} className="text-gray-400 text-lg">✕</button>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="sm:col-span-2 text-sm">Name *<input className={input} value={form.name} onChange={set('name')} placeholder="Fresh Paneer" /></label>
          <label className="text-sm">Name in Bengali<input lang="bn" className={input} value={form.nameBn} onChange={set('nameBn')} placeholder="টাটকা পনির" /></label>
          <label className="text-sm">Category *
            <select className={input} value={form.categoryId} onChange={set('categoryId')}>
              <option value="">Select…</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Price (₹) *<input type="number" min="0" step="0.5" className={input} value={form.basePrice} onChange={set('basePrice')} /></label>
          <label className="text-sm">Pack size<input className={input} value={form.packSize} onChange={set('packSize')} placeholder="200 g, 1 L, 1 pc" /></label>
          <label className="text-sm">Stock quantity<input type="number" min="0" step="1" className={input} value={form.stockQty} onChange={set('stockQty')} /></label>
          <label className="text-sm">Your SKU / code<input className={input} value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value.toUpperCase() }))} /></label>
          <label className="text-sm">MFD<input type="date" className={input} value={form.mfdDate} onChange={set('mfdDate')} /></label>
          <label className="text-sm">Expiry date<input type="date" className={input} value={form.expiryDate} onChange={set('expiryDate')} /></label>
          <label className="sm:col-span-2 text-sm">Description<textarea rows={3} className={cn(input, 'resize-none')} value={form.description} onChange={set('description')} placeholder="Ingredients, how it is made, how to store it…" /></label>
        </div>
        <div>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={e => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} />
          <button type="button" onClick={() => fileRef.current?.click()} className="w-full py-2.5 border-2 border-dashed border-forest-300 rounded-lg text-sm text-forest-700 dark:text-forest-300">
            {files.length ? `${files.length} photo(s) chosen` : '+ Add photos (up to 5)'}
          </button>
          {product && <p className="text-[11px] text-gray-400 mt-1">New photos are added to the existing ones.</p>}
        </div>
        {error && <p className="text-sm text-red-600 bg-red-50 dark:bg-red-950 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2.5 text-sm text-gray-500">Cancel</button>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-forest-600 hover:bg-forest-700 disabled:opacity-60 text-white text-sm font-semibold">
            {saving ? 'Saving…' : product ? 'Save & send for review' : 'Add & send for review'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ── Orders ───────────────────────────────────────────────────────────────────
function OrdersTab() {
  const { showToast } = useToast();
  const [items, setItems] = useState<SellerOrderItem[] | null>(null);
  const load = useCallback(() => jsonFetch<SellerOrderItem[]>('/api/seller/orders').then(setItems).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);

  const toggleReady = async (it: SellerOrderItem) => {
    try {
      await jsonFetch(`/api/seller/order-items/${it.id}/ready`, { method: 'POST', json: { ready: !it.readyAt } });
      showToast(it.readyAt ? 'Marked as not packed' : `${it.name} marked packed 📦`); load();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Could not update', 'error'); }
  };

  return (
    <div className={card}>
      <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800">
        <h2 className="font-bold text-gray-900 dark:text-white">Orders with my products</h2>
        <p className="text-xs text-gray-500 mt-0.5">Pack each item and mark it packed. Amar Gram picks it up and delivers it to the customer.</p>
      </div>
      {!items ? <p className="p-8 text-center text-gray-400">Loading…</p> : items.length === 0 ? (
        <p className="p-10 text-center text-gray-400">No orders yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-xs uppercase text-gray-400">
              <tr>{['Order', 'Product', 'Qty', 'Sale', 'Commission', 'You get', 'Status', ''].map(h => <th key={h} className="px-4 py-3 text-left font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {items.map(it => {
                const st = ORDER_STATUS[it.status as keyof typeof ORDER_STATUS];
                const closed = it.status === 'cancelled';
                return (
                  <tr key={it.id} className={cn(closed && 'opacity-50')}>
                    <td className="px-4 py-3"><p className="font-semibold">{it.orderNumber}</p><p className="text-[11px] text-gray-400">{formatDateTime(it.orderedAt)}</p></td>
                    <td className="px-4 py-3">{it.name} {it.packSize && <span className="text-xs text-gray-400">{it.packSize}</span>}</td>
                    <td className="px-4 py-3 font-bold">× {it.quantity}</td>
                    <td className="px-4 py-3">{formatPrice(it.unitPrice * it.quantity)}</td>
                    <td className="px-4 py-3 text-gray-500">− {formatPrice(it.commission)}</td>
                    <td className="px-4 py-3 font-bold text-forest-700 dark:text-forest-300">{formatPrice(it.earning)}</td>
                    <td className="px-4 py-3 text-xs">{st?.label ?? it.status}{it.paymentStatus !== 'paid' && <span className="block text-amber-600">payment {it.paymentStatus.replace('_', ' ')}</span>}{it.payoutId && <span className="block text-green-600">paid out</span>}</td>
                    <td className="px-4 py-3">
                      {!closed && it.status !== 'delivered' && (
                        <button onClick={() => toggleReady(it)}
                          className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap', it.readyAt ? 'bg-green-100 text-green-800' : 'bg-forest-600 text-white')}>
                          {it.readyAt ? '✓ Packed' : 'Mark packed'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Earnings ─────────────────────────────────────────────────────────────────
function EarningsTab() {
  const [e, setE] = useState<Earnings | null>(null);
  useEffect(() => { jsonFetch<Earnings>('/api/seller/earnings').then(setE).catch(() => {}); }, []);
  if (!e) return <p className="p-8 text-center text-gray-400">Loading…</p>;
  const tiles = [
    { label: 'Due to you',            value: e.due,             note: 'Delivered orders, paid in the next payout', strong: true },
    { label: 'On the way',            value: e.pending,         note: 'Paid orders not delivered yet' },
    { label: 'Paid to you so far',    value: e.paidOut,         note: `${e.payouts.length} payout(s)` },
    { label: 'Total sales',           value: e.totalSales,      note: `Commission ${pct(e.commissionRate)}: ${formatPrice(e.totalCommission)}` },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(t => (
          <div key={t.label} className={cn(card, 'p-5', t.strong && 'border-forest-300 dark:border-forest-700')}>
            <p className="text-xs uppercase tracking-wide text-gray-400">{t.label}</p>
            <p className={cn('text-2xl font-extrabold mt-1', t.strong ? 'text-forest-700 dark:text-forest-300' : 'text-gray-900 dark:text-white')}>{formatPrice(t.value)}</p>
            <p className="text-[11px] text-gray-400 mt-1">{t.note}</p>
          </div>
        ))}
      </div>
      <div className={card}>
        <h2 className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 font-bold text-gray-900 dark:text-white">Payouts</h2>
        {e.payouts.length === 0 ? <p className="p-8 text-center text-gray-400">No payouts yet.</p> : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {e.payouts.map(p => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm">
                <span>{formatDateTime(p.paidAt)} · ref <span className="font-mono">{p.reference}</span>{p.note && <span className="text-gray-400"> · {p.note}</span>}</span>
                <span className="font-bold">{formatPrice(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Shop details ─────────────────────────────────────────────────────────────
function ShopTab({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const { showToast } = useToast();
  const [form, setForm] = useState({ ...seller, gstin: seller.gstin ?? '', fssaiNumber: seller.fssaiNumber ?? '', upiId: seller.upiId ?? '',
    addressLine2: seller.addressLine2 ?? '', shopDescription: seller.shopDescription ?? '', categoriesNote: seller.categoriesNote ?? '' });
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const save = async (ev: React.FormEvent) => {
    ev.preventDefault(); setSaving(true);
    try {
      const r = await jsonFetch<{ seller: Seller }>('/api/seller/me', { method: 'PUT', json: form });
      onSaved(r.seller); showToast('Shop details saved');
    } catch (err) { showToast(err instanceof Error ? err.message : 'Save failed', 'error'); }
    finally { setSaving(false); }
  };
  const F = ({ k, label, hint }: { k: keyof typeof form; label: string; hint?: string }) => (
    <label className="text-sm flex flex-col gap-1">{label}<input className={input} value={String(form[k] ?? '')} onChange={set(k)} />{hint && <span className="text-[11px] text-gray-400">{hint}</span>}</label>
  );
  return (
    <form onSubmit={save} className={cn(card, 'p-6 grid sm:grid-cols-2 gap-4')}>
      {F({ k: 'shopName', label: 'Shop name' })}{F({ k: 'ownerName', label: 'Owner name' })}
      {F({ k: 'phone', label: 'Mobile' })}{F({ k: 'email', label: 'Email' })}
      {F({ k: 'addressLine1', label: 'Address' })}{F({ k: 'addressLine2', label: 'Area / landmark' })}
      {F({ k: 'city', label: 'City' })}{F({ k: 'state', label: 'State' })}{F({ k: 'pincode', label: 'PIN code' })}
      {F({ k: 'gstin', label: 'GSTIN' })}{F({ k: 'fssaiNumber', label: 'FSSAI number' })}
      {F({ k: 'pan', label: 'PAN', hint: 'Leave as is to keep it' })}
      {F({ k: 'bankAccountName', label: 'Account holder' })}{F({ k: 'bankAccountNumber', label: 'Account number', hint: 'Leave as is to keep it' })}
      {F({ k: 'bankIfsc', label: 'IFSC' })}{F({ k: 'upiId', label: 'UPI ID' })}
      <div className="sm:col-span-2 flex justify-end">
        <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-forest-600 hover:bg-forest-700 disabled:opacity-60 text-white text-sm font-semibold">{saving ? 'Saving…' : 'Save details'}</button>
      </div>
    </form>
  );
}
