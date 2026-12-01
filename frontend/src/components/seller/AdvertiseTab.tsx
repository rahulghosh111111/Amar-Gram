'use client';

// src/components/seller/AdvertiseTab.tsx
// Seller Dashboard → Advertise: pay a monthly price (from ₹70) to put a product
// in the home page slides and at the top of the product lists. The highest
// monthly price is shown first. Payment is by UPI; Amar Gram checks it and
// starts the ad.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { jsonFetch, formatDay } from '../../utils/http';
import { formatPrice } from '../../utils/money';
import { cn } from '../../utils/cn';

export interface SellerAd {
  id: number; cactusId: number; productName: string; categoryName: string; monthlyBid: number; months: number;
  amount: number; headline: string | null; paymentRef: string; status: 'pending' | 'active' | 'expired' | 'rejected' | 'cancelled';
  reviewNote: string | null; startsAt: string | null; endsAt: string | null; createdAt: string; rank?: number | null;
  shopName?: string; sellerId?: number;
}
interface AdsData { ads: SellerAd[]; minMonthly: number; upiId: string | null; leaderboard: { monthlyBid: number; categoryName: string; endsAt: string }[] }
interface LiveProduct { id: number; name: string; categoryName: string; reviewStatus: string }

export const AD_STATUS: Record<SellerAd['status'], { label: string; cls: string }> = {
  pending:   { label: 'Checking payment', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  active:    { label: 'Running',          cls: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300' },
  expired:   { label: 'Ended',            cls: 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  rejected:  { label: 'Rejected',         cls: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  cancelled: { label: 'Cancelled',        cls: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400' },
};

const input = 'w-full px-3 py-2.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-cream dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500';
const card  = 'rounded-2xl border border-gray-200 dark:border-gray-700 bg-cream dark:bg-gray-900';

export function AdvertiseTab() {
  const { showToast } = useToast();
  const [data, setData] = useState<AdsData | null>(null);
  const [products, setProducts] = useState<LiveProduct[]>([]);
  const [form, setForm] = useState({ cactusId: '', monthlyBid: '', months: '1', headline: '', paymentRef: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    jsonFetch<AdsData>('/api/seller/ads').then(d => {
      setData(d); setForm(f => (f.monthlyBid ? f : { ...f, monthlyBid: String(d.minMonthly) }));
    }).catch(() => {});
    jsonFetch<LiveProduct[]>('/api/seller/products').then(p => setProducts(p.filter(x => x.reviewStatus === 'approved'))).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const bid = Number(form.monthlyBid) || 0;
  const months = Number(form.months) || 1;
  const total = Math.round(bid * months * 100) / 100;
  const top = data?.leaderboard[0]?.monthlyBid ?? null;
  // Where this price would rank among running ads
  const wouldRank = useMemo(() => (data ? data.leaderboard.filter(l => l.monthlyBid >= bid).length + 1 : 1), [data, bid]);
  const upiLink = data?.upiId && total > 0
    ? `upi://pay?pa=${encodeURIComponent(data.upiId)}&pn=${encodeURIComponent('Amar Gram')}&am=${total.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Amar Gram ad')}`
    : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (!form.cactusId) { setError('Choose a product to advertise.'); return; }
    if (data && bid < data.minMonthly) { setError(`The monthly price must be at least ${formatPrice(data.minMonthly)}.`); return; }
    setSaving(true);
    try {
      await jsonFetch('/api/seller/ads', { method: 'POST', json: { ...form, cactusId: Number(form.cactusId), monthlyBid: bid, months } });
      showToast('Ad sent! It starts as soon as we confirm your payment. 📣');
      setForm({ cactusId: '', monthlyBid: String(data?.minMonthly ?? 70), months: '1', headline: '', paymentRef: '' });
      load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not send the ad'); }
    finally { setSaving(false); }
  };

  const cancel = async (ad: SellerAd) => {
    if (!window.confirm('Cancel this ad request?')) return;
    try { await jsonFetch(`/api/seller/ads/${ad.id}/cancel`, { method: 'POST' }); showToast('Ad cancelled'); load(); }
    catch (err) { showToast(err instanceof Error ? err.message : 'Could not cancel', 'error'); }
  };

  if (!data) return <p className="p-8 text-center text-gray-400">Loading…</p>;

  return (
    <div className="grid lg:grid-cols-5 gap-6">
      {/* ── New ad ── */}
      <form onSubmit={submit} className={cn(card, 'lg:col-span-3 p-6 flex flex-col gap-4')}>
        <div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">📣 Advertise a product</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Your product appears in the home page slides and at the <strong>top of the product lists</strong>.
            From <strong>{formatPrice(data.minMonthly)} a month</strong>. Shops that pay more per month are shown first.
          </p>
        </div>
        <label className="text-sm">Product *
          <select className={input} value={form.cactusId} onChange={e => setForm(f => ({ ...f, cactusId: e.target.value }))}>
            <option value="">{products.length ? 'Choose one of your live products…' : 'You have no live products yet'}</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name} · {p.categoryName}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">Price per month (₹) *
            <input type="number" min={data.minMonthly} step="10" className={input} value={form.monthlyBid} onChange={e => setForm(f => ({ ...f, monthlyBid: e.target.value }))} />
          </label>
          <label className="text-sm">Months *
            <select className={input} value={form.months} onChange={e => setForm(f => ({ ...f, months: e.target.value }))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>{m} month{m > 1 ? 's' : ''}</option>)}
            </select>
          </label>
        </div>
        <p className={cn('text-xs rounded-lg px-3 py-2', wouldRank === 1 ? 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300' : 'bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300')}>
          {wouldRank === 1
            ? `At ${formatPrice(bid)}/month your ad would be shown first.`
            : `At ${formatPrice(bid)}/month your ad would be #${wouldRank}. Offer more than ${formatPrice(top ?? 0)} to be first.`}
        </p>
        <label className="text-sm">Slide text <span className="text-gray-400">(optional, 80 letters)</span>
          <input className={input} maxLength={80} value={form.headline} onChange={e => setForm(f => ({ ...f, headline: e.target.value }))} placeholder="Pure desi ghee from Bardhaman – 10% off" />
        </label>

        <div className="rounded-xl border border-forest-200 dark:border-forest-800 bg-forest-50 dark:bg-forest-950/40 p-4 text-sm">
          <p className="font-semibold text-gray-900 dark:text-white">Pay {formatPrice(total)} <span className="font-normal text-gray-500">({formatPrice(bid)} × {months} month{months > 1 ? 's' : ''})</span></p>
          {data.upiId ? (
            <p className="mt-1 text-gray-600 dark:text-gray-300">
              Send it by UPI to <span className="font-mono font-semibold">{data.upiId}</span>
              {upiLink && <> or <a href={upiLink} className="underline font-semibold text-forest-700 dark:text-forest-300">open your UPI app</a></>}, then enter the transaction reference (UTR) below.
            </p>
          ) : <p className="mt-1 text-amber-700">The shop's UPI ID is not set up yet. Contact Amar Gram to pay.</p>}
        </div>
        <label className="text-sm">UPI / bank transaction reference (UTR) *
          <input className={input} value={form.paymentRef} onChange={e => setForm(f => ({ ...f, paymentRef: e.target.value.trim() }))} placeholder="e.g. 412345678901" />
        </label>
        {error && <p className="text-sm text-red-600 bg-red-50 dark:bg-red-950 rounded-lg px-3 py-2">{error}</p>}
        <button type="submit" disabled={saving || !products.length} className="self-start px-6 py-3 rounded-xl bg-forest-600 hover:bg-forest-700 disabled:opacity-50 text-white font-semibold">
          {saving ? 'Sending…' : 'Send ad for approval'}
        </button>
        <p className="text-[11px] text-gray-400">The ad starts when Amar Gram confirms your payment (usually the same day) and runs for the months you chose. Ad payments are not refundable once the ad has started.</p>
      </form>

      {/* ── Current prices + my ads ── */}
      <div className="lg:col-span-2 flex flex-col gap-6">
        <div className={cn(card, 'p-5')}>
          <h3 className="font-bold text-gray-900 dark:text-white mb-2">Running ads right now</h3>
          {data.leaderboard.length === 0 ? <p className="text-sm text-gray-500">No ads are running. Be the first, from {formatPrice(data.minMonthly)}/month!</p> : (
            <ol className="flex flex-col gap-1.5 text-sm">
              {data.leaderboard.map((l, i) => (
                <li key={i} className="flex justify-between"><span>#{i + 1} · {l.categoryName}</span><span className="font-semibold">{formatPrice(l.monthlyBid)}/month</span></li>
              ))}
            </ol>
          )}
        </div>
        <div className={card}>
          <h3 className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 font-bold text-gray-900 dark:text-white">My ads</h3>
          {data.ads.length === 0 ? <p className="p-6 text-center text-sm text-gray-400">No ads yet.</p> : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {data.ads.map(ad => (
                <li key={ad.id} className="px-5 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-gray-900 dark:text-white truncate">{ad.productName}</span>
                    <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap', AD_STATUS[ad.status].cls)}>{AD_STATUS[ad.status].label}</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {formatPrice(ad.monthlyBid)}/month × {ad.months} = {formatPrice(ad.amount)}
                    {ad.status === 'active' && ad.endsAt && <> · until {formatDay(ad.endsAt)}{ad.rank ? ` · shown #${ad.rank}` : ''}</>}
                  </p>
                  {ad.status === 'rejected' && ad.reviewNote && <p className="text-xs text-red-600 mt-0.5">Reason: {ad.reviewNote}</p>}
                  {ad.status === 'pending' && <button onClick={() => cancel(ad)} className="text-xs text-gray-500 underline mt-1">Cancel request</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
