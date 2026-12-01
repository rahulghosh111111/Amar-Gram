'use client';

// src/components/admin/SellersPanel.tsx
// Admin side of the marketplace: seller applications (approve / reject /
// suspend, set commission), seller products waiting for review, and payouts
// (what each seller is owed after delivery, and recording the bank transfer).

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useToast } from '../../context/ToastContext';
import { jsonFetch, formatDateTime } from '../../utils/http';
import { formatPrice } from '../../utils/money';
import { categoryEmoji } from '../../utils/categoryEmoji';
import { formatDate } from '../../utils/grocery';
import { BUSINESS_TYPES, SELLER_STATUS, pct, type Seller } from '../../utils/seller';
import type { SellerStatus } from '../../context/AuthContext';
import { cn } from '../../utils/cn';
import { AD_STATUS, type SellerAd } from '../seller/AdvertiseTab';
import { formatDay } from '../../utils/http';

interface ReviewItem {
  id: number; name: string; nameBn: string | null; description: string | null; basePrice: number; categoryName: string;
  packSize: string | null; stockQty: number | null; sku: string | null; mfdDate: string | null; expiryDate: string | null;
  updatedAt: string; sellerId: number; shopName: string; fssaiNumber: string | null; thumbnailUrl: string | null;
}
interface PayoutDue {
  sellerId: number; shopName: string; ownerName: string; bankAccountName: string; bankAccountNumber: string;
  bankIfsc: string; upiId: string | null; items: number; due: number; commission: number;
}
interface PayoutData { due: PayoutDue[]; history: { id: number; amount: number; reference: string; note: string | null; paidAt: string; shopName: string }[] }

type Section = 'applications' | 'reviews' | 'ads' | 'payouts';
const box = 'bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden';
const input = 'px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-cream dark:bg-gray-800 text-gray-900 dark:text-gray-100';

export function SellersPanel() {
  const [section, setSection] = useState<Section>('applications');
  const [counts, setCounts] = useState<{ pending: number; reviews: number; ads: number; payouts: number }>({ pending: 0, reviews: 0, ads: 0, payouts: 0 });

  const refreshCounts = useCallback(async () => {
    try {
      const [s, r, p, a] = await Promise.all([
        jsonFetch<{ counts: Record<string, number> }>('/api/admin/sellers?status=pending'),
        jsonFetch<ReviewItem[]>('/api/admin/product-reviews'),
        jsonFetch<PayoutData>('/api/admin/payouts'),
        jsonFetch<{ counts: { pending: number } }>('/api/admin/ads?status=pending'),
      ]);
      setCounts({ pending: s.counts.pending ?? 0, reviews: r.length, ads: a.counts.pending ?? 0, payouts: p.due.length });
    } catch { /* counts stay */ }
  }, []);
  useEffect(() => { refreshCounts(); }, [refreshCounts]);

  const TABS: { key: Section; label: string; n: number }[] = [
    { key: 'applications', label: 'Seller applications', n: counts.pending },
    { key: 'reviews',      label: 'Products to review',   n: counts.reviews },
    { key: 'ads',          label: 'Ads',                  n: counts.ads },
    { key: 'payouts',      label: 'Payouts due',          n: counts.payouts },
  ];

  return (
    <section id="sellers" className={cn(box, 'scroll-mt-20')}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-gray-100 dark:border-gray-800">
        <div>
          <h2 className="font-display text-xl text-gray-900 dark:text-white">🏪 Sellers</h2>
          <p className="text-xs text-gray-400">Other shops selling on Amar Gram</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setSection(t.key)}
              className={cn('px-3 py-1.5 rounded-full text-xs font-semibold border',
                section === t.key ? 'bg-forest-600 border-forest-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300')}>
              {t.label}{t.n > 0 && <span className={cn('ml-1.5 px-1.5 rounded-full', section === t.key ? 'bg-white/25' : 'bg-terracotta-500 text-white')}>{t.n}</span>}
            </button>
          ))}
        </div>
      </div>
      {section === 'applications' && <Applications onChange={refreshCounts} />}
      {section === 'reviews'      && <Reviews onChange={refreshCounts} />}
      {section === 'ads'          && <Ads onChange={refreshCounts} />}
      {section === 'payouts'      && <Payouts onChange={refreshCounts} />}
    </section>
  );
}

// ── Applications ─────────────────────────────────────────────────────────────
function Applications({ onChange }: { onChange: () => void }) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<SellerStatus | 'all'>('pending');
  const [data, setData] = useState<{ sellers: Seller[]; counts: Record<string, number> } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() =>
    jsonFetch<{ sellers: Seller[]; counts: Record<string, number> }>(`/api/admin/sellers${filter === 'all' ? '' : `?status=${filter}`}`)
      .then(setData).catch(() => setData({ sellers: [], counts: {} })), [filter]);
  useEffect(() => { load(); }, [load]);

  const decide = async (s: Seller, status: 'approved' | 'rejected' | 'suspended', commission?: string) => {
    let note = '';
    if (status !== 'approved') {
      note = window.prompt(status === 'rejected' ? 'Why is it rejected? (the seller sees this)' : 'Why is the seller suspended? (the seller sees this)') ?? '';
      if (!note.trim()) return;
    }
    setBusy(true);
    try {
      await jsonFetch(`/api/admin/sellers/${s.id}/status`, { method: 'POST', json: {
        status, note, ...(commission !== undefined && commission !== '' ? { commissionRate: Number(commission) / 100 } : {}) } });
      showToast(`${s.shopName}: ${SELLER_STATUS[status].label}`);
      load(); onChange();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Could not update', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <div className="flex gap-2 flex-wrap px-5 py-3 border-b border-gray-100 dark:border-gray-800">
        {(['pending', 'approved', 'rejected', 'suspended', 'all'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={cn('px-3 py-1 rounded-full text-xs font-semibold border', filter === f ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 border-transparent' : 'border-gray-200 dark:border-gray-700 text-gray-500')}>
            {f === 'all' ? 'All' : SELLER_STATUS[f].label}{f !== 'all' && data?.counts[f] ? ` (${data.counts[f]})` : ''}
          </button>
        ))}
      </div>
      {!data ? <p className="p-8 text-center text-gray-400 text-sm">Loading…</p> : data.sellers.length === 0 ? (
        <p className="p-10 text-center text-gray-400 text-sm">No sellers here.</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {data.sellers.map(s => (
            <SellerRow key={s.id} s={s} open={open === s.id} busy={busy} onToggle={() => setOpen(open === s.id ? null : s.id)} onDecide={decide} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SellerRow({ s, open, busy, onToggle, onDecide }: {
  s: Seller; open: boolean; busy: boolean; onToggle: () => void;
  onDecide: (s: Seller, status: 'approved' | 'rejected' | 'suspended', commission?: string) => void;
}) {
  const [commission, setCommission] = useState(String(Math.round(s.commissionRate * 1000) / 10));
  const rows: [string, React.ReactNode][] = [
    ['Owner', `${s.ownerName} · ${s.phone} · ${s.email}`],
    ['Account', `${s.username ?? ''} (${s.accountEmail ?? ''})`],
    ['Business', BUSINESS_TYPES.find(b => b.value === s.businessType)?.label ?? s.businessType],
    ['Will sell', s.categoriesNote || '—'],
    ['Address', [s.addressLine1, s.addressLine2, `${s.city}, ${s.state} ${s.pincode}`].filter(Boolean).join(', ')],
    ['PAN', s.pan], ['GSTIN', s.gstin || '—'], ['FSSAI', s.fssaiNumber || (s.sellsFood ? '⚠️ missing' : 'not selling food')],
    ['Bank', `${s.bankAccountName} · ${s.bankAccountNumber} · ${s.bankIfsc}${s.upiId ? ` · UPI ${s.upiId}` : ''}`],
    ['Applied', formatDateTime(s.createdAt)],
  ];
  return (
    <li>
      <button onClick={onToggle} className="w-full flex flex-wrap items-center gap-3 px-5 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/40">
        <span className="font-semibold text-gray-900 dark:text-white">{s.shopName}</span>
        <span className="text-xs text-gray-400">{s.city} · {s.ownerName}</span>
        <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded-full', SELLER_STATUS[s.status].cls)}>{SELLER_STATUS[s.status].label}</span>
        <span className="ml-auto text-xs text-gray-400">{s.productCount ?? 0} products{s.pendingProducts ? ` · ${s.pendingProducts} to review` : ''} · {pct(s.commissionRate)}</span>
      </button>
      {open && (
        <div className="px-5 pb-5">
          <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm bg-gray-50 dark:bg-gray-800/40 rounded-xl p-4">
            {rows.map(([k, v]) => (<div key={k} className="flex gap-2"><dt className="w-20 flex-shrink-0 text-gray-400">{k}</dt><dd className="text-gray-800 dark:text-gray-200 break-all">{v}</dd></div>))}
          </dl>
          {s.statusNote && <p className="mt-2 text-xs text-red-600">Last note: {s.statusNote}</p>}
          <p className="mt-3 text-[11px] text-gray-400">
            Check before approving: PAN name matches the bank account holder; FSSAI number is valid on foscos.fssai.gov.in; GSTIN (if given) is active on gst.gov.in.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {s.status !== 'approved' && (
              <>
                <label className="text-xs text-gray-500 flex items-center gap-1">Commission
                  <input type="number" min="0" max="99" step="0.5" value={commission} onChange={e => setCommission(e.target.value)} className={cn(input, 'w-20')} /> %
                </label>
                <button disabled={busy} onClick={() => onDecide(s, 'approved', commission)} className="px-4 py-2 rounded-lg bg-forest-600 text-white text-sm font-semibold disabled:opacity-50">Approve</button>
              </>
            )}
            {s.status === 'pending' && <button disabled={busy} onClick={() => onDecide(s, 'rejected')} className="px-4 py-2 rounded-lg border border-red-300 text-red-600 text-sm font-semibold">Reject</button>}
            {s.status === 'approved' && <button disabled={busy} onClick={() => onDecide(s, 'suspended')} className="px-4 py-2 rounded-lg border border-red-300 text-red-600 text-sm font-semibold">Suspend</button>}
          </div>
        </div>
      )}
    </li>
  );
}

// ── Product reviews ──────────────────────────────────────────────────────────
function Reviews({ onChange }: { onChange: () => void }) {
  const { showToast } = useToast();
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const load = useCallback(() => jsonFetch<ReviewItem[]>('/api/admin/product-reviews').then(setItems).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);

  const review = async (p: ReviewItem, action: 'approve' | 'reject') => {
    let note = '';
    if (action === 'reject') { note = window.prompt('What should the seller fix? (they see this)') ?? ''; if (!note.trim()) return; }
    try {
      await jsonFetch(`/api/admin/products/${p.id}/review`, { method: 'POST', json: { action, note } });
      showToast(action === 'approve' ? `${p.name} is now live` : `${p.name} sent back to the seller`);
      load(); onChange();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Could not update', 'error'); }
  };

  if (!items) return <p className="p-8 text-center text-gray-400 text-sm">Loading…</p>;
  if (!items.length) return <p className="p-10 text-center text-gray-400 text-sm">Nothing to review. 🎉</p>;
  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-800">
      <li className="px-5 py-2 text-[11px] text-gray-400">Check: name and photo match, price is fair, pack size and dates are filled in, not expired, allowed to sell.</li>
      {items.map(p => (
        <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
          <div className="w-14 h-14 rounded-lg overflow-hidden bg-sage dark:bg-gray-800 flex items-center justify-center text-2xl flex-shrink-0">
            {p.thumbnailUrl ? <img src={p.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : categoryEmoji(p.categoryName, p.name)}
          </div>
          <div className="flex-1 min-w-[220px]">
            <p className="font-semibold text-gray-900 dark:text-white">{p.name} {p.nameBn && <span lang="bn" className="text-sm font-normal text-gray-500">{p.nameBn}</span>}</p>
            <p className="text-xs text-gray-500">{p.shopName} · {p.categoryName} · {p.packSize || 'no pack size'} · stock {p.stockQty ?? '—'}{p.expiryDate ? ` · exp ${formatDate(p.expiryDate)}` : ''}</p>
            {p.description && <p className="text-xs text-gray-400 line-clamp-2 mt-0.5">{p.description}</p>}
          </div>
          <span className="font-bold text-terracotta-600">{formatPrice(p.basePrice)}</span>
          <div className="flex gap-1.5">
            <Link href={`/product/${p.id}`} className="px-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700">Preview</Link>
            <button onClick={() => review(p, 'approve')} className="px-3 py-1.5 text-xs rounded-lg bg-forest-600 text-white font-semibold">Approve</button>
            <button onClick={() => review(p, 'reject')} className="px-3 py-1.5 text-xs rounded-lg border border-red-300 text-red-600 font-semibold">Reject</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ── Payouts ──────────────────────────────────────────────────────────────────
function Payouts({ onChange }: { onChange: () => void }) {
  const { showToast } = useToast();
  const [data, setData] = useState<PayoutData | null>(null);
  const [refs, setRefs] = useState<Record<number, string>>({});
  const load = useCallback(() => jsonFetch<PayoutData>('/api/admin/payouts').then(setData).catch(() => setData({ due: [], history: [] })), []);
  useEffect(() => { load(); }, [load]);

  const pay = async (d: PayoutDue) => {
    const reference = (refs[d.sellerId] ?? '').trim();
    if (!reference) { showToast('Enter the bank UTR / UPI reference of your transfer first', 'error'); return; }
    if (!window.confirm(`Record ${formatPrice(d.due)} paid to ${d.shopName} (ref ${reference})?`)) return;
    try {
      await jsonFetch('/api/admin/payouts', { method: 'POST', json: { sellerId: d.sellerId, reference } });
      showToast(`Payout to ${d.shopName} recorded 💸`); load(); onChange();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Could not record payout', 'error'); }
  };

  if (!data) return <p className="p-8 text-center text-gray-400 text-sm">Loading…</p>;
  return (
    <div>
      <p className="px-5 py-2 text-[11px] text-gray-400">
        Amounts are for delivered and paid orders: sale price minus commission. Send the money from your bank or UPI app first, then record the reference here.
      </p>
      {data.due.length === 0 ? <p className="p-8 text-center text-gray-400 text-sm">No payouts due.</p> : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {data.due.map(d => (
            <li key={d.sellerId} className="flex flex-wrap items-center gap-4 px-5 py-3">
              <div className="flex-1 min-w-[220px]">
                <p className="font-semibold text-gray-900 dark:text-white">{d.shopName}</p>
                <p className="text-xs text-gray-500">{d.bankAccountName} · A/c {d.bankAccountNumber} · {d.bankIfsc}{d.upiId ? ` · UPI ${d.upiId}` : ''}</p>
                <p className="text-[11px] text-gray-400">{d.items} item(s) · commission kept {formatPrice(d.commission)}</p>
              </div>
              <span className="text-lg font-extrabold text-forest-700 dark:text-forest-300">{formatPrice(d.due)}</span>
              <input value={refs[d.sellerId] ?? ''} onChange={e => setRefs(r => ({ ...r, [d.sellerId]: e.target.value }))} placeholder="UTR / UPI ref" className={cn(input, 'w-40')} />
              <button onClick={() => pay(d)} className="px-3 py-2 text-xs rounded-lg bg-forest-600 text-white font-semibold">Mark paid</button>
            </li>
          ))}
        </ul>
      )}
      {data.history.length > 0 && (
        <details className="border-t border-gray-100 dark:border-gray-800">
          <summary className="px-5 py-3 text-sm font-semibold cursor-pointer text-gray-600 dark:text-gray-300">Recent payouts ({data.history.length})</summary>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {data.history.map(h => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2 px-5 py-2 text-sm">
                <span>{formatDateTime(h.paidAt)} · {h.shopName} · ref <span className="font-mono">{h.reference}</span></span>
                <span className="font-bold">{formatPrice(h.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// ── Ads ──────────────────────────────────────────────────────────────────────
// Sellers pay by UPI and enter the reference. Check the money arrived in your
// UPI / bank app, then approve: the ad starts now and runs for the paid months.
function Ads({ onChange }: { onChange: () => void }) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'pending' | 'active' | 'expired' | 'rejected'>('pending');
  const [data, setData] = useState<{ ads: SellerAd[]; counts: { pending: number; active: number }; upiId: string | null } | null>(null);
  const load = useCallback(() =>
    jsonFetch<{ ads: SellerAd[]; counts: { pending: number; active: number }; upiId: string | null }>(`/api/admin/ads?status=${filter}`)
      .then(setData).catch(() => setData({ ads: [], counts: { pending: 0, active: 0 }, upiId: null })), [filter]);
  useEffect(() => { load(); }, [load]);

  const review = async (ad: SellerAd, action: 'approve' | 'reject') => {
    let note = '';
    if (action === 'reject') { note = window.prompt('Why is the ad rejected? (e.g. payment not received)') ?? ''; if (!note.trim()) return; }
    else if (!window.confirm(`Did you receive ${formatPrice(ad.amount)} with reference ${ad.paymentRef}? The ad will start now for ${ad.months} month(s).`)) return;
    try {
      await jsonFetch(`/api/admin/ads/${ad.id}/review`, { method: 'POST', json: { action, note } });
      showToast(action === 'approve' ? `Ad for ${ad.productName} is live 📣` : 'Ad rejected');
      load(); onChange();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Could not update', 'error'); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-gray-100 dark:border-gray-800">
        {(['pending', 'active', 'expired', 'rejected'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={cn('px-3 py-1 rounded-full text-xs font-semibold border', filter === f ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 border-transparent' : 'border-gray-200 dark:border-gray-700 text-gray-500')}>
            {{ pending: 'Check payment', active: 'Running', expired: 'Ended', rejected: 'Rejected / cancelled' }[f]}
            {f === 'pending' && data?.counts.pending ? ` (${data.counts.pending})` : ''}{f === 'active' && data?.counts.active ? ` (${data.counts.active})` : ''}
          </button>
        ))}
        {data?.upiId && <span className="ml-auto text-[11px] text-gray-400">Sellers pay to {data.upiId}</span>}
      </div>
      {!data ? <p className="p-8 text-center text-gray-400 text-sm">Loading…</p> : data.ads.length === 0 ? (
        <p className="p-10 text-center text-gray-400 text-sm">No ads here.</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {data.ads.map((ad, i) => (
            <li key={ad.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
              {filter === 'active' && <span className="w-7 text-center font-bold text-forest-700 dark:text-forest-300">#{i + 1}</span>}
              <div className="flex-1 min-w-[220px]">
                <p className="font-semibold text-gray-900 dark:text-white">{ad.productName} <span className="text-xs font-normal text-gray-400">· {ad.shopName}</span></p>
                <p className="text-xs text-gray-500">{ad.categoryName}{ad.headline ? ` · "${ad.headline}"` : ''}</p>
                <p className="text-xs text-gray-500">
                  {formatPrice(ad.monthlyBid)}/month × {ad.months} = <strong>{formatPrice(ad.amount)}</strong> · ref <span className="font-mono">{ad.paymentRef}</span>
                  {ad.endsAt && ad.status !== 'pending' && <> · until {formatDay(ad.endsAt)}</>}
                </p>
                {ad.reviewNote && <p className="text-xs text-red-600">Reason: {ad.reviewNote}</p>}
              </div>
              <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded-full', AD_STATUS[ad.status].cls)}>{AD_STATUS[ad.status].label}</span>
              {ad.status === 'pending' && (
                <div className="flex gap-1.5">
                  <button onClick={() => review(ad, 'approve')} className="px-3 py-1.5 text-xs rounded-lg bg-forest-600 text-white font-semibold">Payment received · Start</button>
                  <button onClick={() => review(ad, 'reject')} className="px-3 py-1.5 text-xs rounded-lg border border-red-300 text-red-600 font-semibold">Reject</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
