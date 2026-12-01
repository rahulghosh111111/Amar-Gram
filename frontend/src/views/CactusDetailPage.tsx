'use client';

// src/views/CactusDetailPage.tsx
// Changes vs previous version:
//  1. Description no longer shown below the name — moved to accordion below action panel
//  2. "Care Tips" accordion added below Description accordion
//  3. Gallery uses new horizontal 5-thumbnail strip (CactusGallery updated separately)

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth }               from '../context/AuthContext';
import { useAuthModal }          from '../context/AuthModalContext';
import { useCart }               from '../context/CartContext';
import { useToast }              from '../context/ToastContext';
import { CactusDetail, AuctionInfo, BidHistory } from '../types';
import { CactusGallery }         from '../components/cactus/CactusGallery';
import { Badge }                 from '../components/ui/Badge';
import { CactusDetailSkeleton }  from '../components/ui/LoadingSkeleton';
import { cn }                    from '../utils/cn';
import { formatPrice } from '@/utils/money';
import { categoryEmoji } from '../utils/categoryEmoji';
import { careTipsFor } from '../utils/careTips';
import { jsonFetch } from '../utils/http';
import { ProductExtras } from '../components/cactus/ProductExtras';
import { daysUntil, expiryState, formatDate, isAvailable, LOW_STOCK } from '../utils/grocery';


// ── Countdown ─────────────────────────────────────────────────
function useCountdown(endsAt: string | null) {
  const [time, setTime] = useState({ h: 0, m: 0, s: 0, expired: true });
  useEffect(() => {
    if (!endsAt) return;
    const calc = () => {
      const ms = new Date(endsAt).getTime() - Date.now();
      if (ms <= 0) return setTime({ h: 0, m: 0, s: 0, expired: true });
      setTime({
        h: Math.floor(ms / 3_600_000),
        m: Math.floor((ms % 3_600_000) / 60_000),
        s: Math.floor((ms % 60_000) / 1_000),
        expired: false,
      });
    };
    calc();
    const id = setInterval(calc, 1_000);
    return () => clearInterval(id);
  }, [endsAt]);
  return time;
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return hrs < 24 ? `${hrs} hr ago` : `${Math.floor(hrs / 24)}d ago`;
}

function getAvatar(username: string) {
  const colors = [
    'bg-violet-100 dark:bg-violet-900 text-violet-700 dark:text-violet-300',
    'bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300',
    'bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300',
    'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300',
    'bg-rose-100 dark:bg-rose-900 text-rose-700 dark:text-rose-300',
  ];
  return {
    initials: username.slice(0, 2).toUpperCase(),
    color:    colors[username.charCodeAt(0) % colors.length],
  };
}

// ── Accordion component ───────────────────────────────────────
function Accordion({
  title, icon, defaultOpen = false, children,
}: {
  title: string; icon?: string; defaultOpen?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-gray-200 dark:border-gray-700">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between py-4 text-left group"
      >
        <span className="flex items-center gap-2.5 text-sm font-medium text-gray-800 dark:text-gray-200">
          {icon && <span className="text-base">{icon}</span>}
          {title}
        </span>
        {/* Chevron */}
        <svg
          className={cn(
            'w-4 h-4 text-gray-400 transition-transform duration-200 flex-shrink-0',
            open ? 'rotate-180' : 'rotate-0',
          )}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Animated content */}
      <div className={cn(
        'overflow-hidden transition-all duration-300',
        open ? 'max-h-[600px] opacity-100 mb-4' : 'max-h-0 opacity-0',
      )}>
        {children}
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────
export function CactusDetailPage() {
  const { id }   = useParams<{ id: string }>() ?? {};
  const router   = useRouter();

  const { user, isLoggedIn } = useAuth();
  const { openModal }        = useAuthModal();
  const { addToCart, isInCart } = useCart();
  const { showToast }           = useToast();

  const [cactus,      setCactus]      = useState<CactusDetail | null>(null);
  const [auction,     setAuction]     = useState<AuctionInfo | null>(null);
  const [bidHistory,  setBidHistory]  = useState<BidHistory[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [loadError,   setLoadError]   = useState<string | null>(null);
  const [selectedBid, setSelectedBid] = useState(0);
  const [placing,     setPlacing]     = useState(false);
  const [bidSuccess,  setBidSuccess]  = useState(false);
  const [bidError,    setBidError]    = useState('');
  const [adding,      setAdding]      = useState(false);

  const inCart = cactus ? isInCart(cactus.id) : false;
  const soldOut = cactus ? !isAvailable(cactus) : false;
  // "Notify me" for sold-out products: null = not loaded / not logged in
  const [notifyOn,  setNotifyOn]  = useState<boolean | null>(null);
  const [notifying, setNotifying] = useState(false);
  useEffect(() => {
    if (!cactus || !soldOut || !isLoggedIn) { setNotifyOn(null); return; }
    jsonFetch<{ subscribed: boolean }>(`/api/cactus/${cactus.id}/notify-me`)
      .then(r => setNotifyOn(r.subscribed)).catch(() => setNotifyOn(null));
  }, [cactus?.id, soldOut, isLoggedIn]);

  const toggleNotify = async () => {
    if (!cactus) return;
    if (!isLoggedIn) { openModal('Log in so we can email you when this is back in stock.', 'login'); return; }
    setNotifying(true);
    try {
      const r = await jsonFetch<{ subscribed: boolean }>(`/api/cactus/${cactus.id}/notify-me`, { method: notifyOn ? 'DELETE' : 'POST' });
      setNotifyOn(r.subscribed);
      showToast(r.subscribed ? "Done! We'll email you as soon as it's back 🔔" : 'Alert cancelled', r.subscribed ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Something went wrong', 'error');
    } finally {
      setNotifying(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    const numId = Number(id);
    if (isNaN(numId)) { setLoadError('Invalid ID'); setLoading(false); return; }

    setLoading(true);
    setLoadError(null);
    setCactus(null);
    setAuction(null);
    setBidHistory([]);

    fetch(`/api/cactus/${numId}`, { credentials: 'include' })
      .then(async res => {
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
        return res.json() as Promise<CactusDetail>;
      })
      .then(async data => {
        setCactus(data);
        if (data.auction) {
          setAuction(data.auction);
          setSelectedBid(
            parseFloat((data.auction.currentPrice + data.auction.bidIncrement).toFixed(2)),
          );
          fetch(`/api/auction/history/${numId}`, { credentials: 'include' })
            .then(r => r.ok ? r.json() : [])
            .then(setBidHistory)
            .catch(() => {});
        }
      })
      .catch(err => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  const countdown = useCountdown(auction?.endsAt ?? null);

  const bidOptions = auction
    ? Array.from({ length: 8 }, (_, i) =>
        parseFloat((auction.currentPrice + auction.bidIncrement * (i + 1)).toFixed(2)),
      )
    : [];

  const handlePlaceBid = async () => {
    if (!isLoggedIn) {
      openModal('Please log in to place a bid. Your bid history is saved to your account.', 'login');
      return;
    }
    if (!cactus || !auction || placing) return;
    setPlacing(true); setBidError(''); setBidSuccess(false);
    try {
      const res = await fetch('/api/auction/bid', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cactusId: cactus.id, userId: user!.id, amount: selectedBid }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setAuction(prev => prev
        ? { ...prev, currentPrice: selectedBid, totalBids: prev.totalBids + 1 }
        : prev,
      );
      setBidHistory(prev => [
        { id: body.id, username: user!.username, amount: selectedBid, placedAt: new Date().toISOString() },
        ...prev,
      ]);
      setSelectedBid(parseFloat((selectedBid + auction.bidIncrement).toFixed(2)));
      setBidSuccess(true);
      showToast(`Bid of ${formatPrice(selectedBid)} placed! 🎉`);
      setTimeout(() => setBidSuccess(false), 4_000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to place bid';
      setBidError(msg); showToast(msg, 'error');
    } finally {
      setPlacing(false);
    }
  };

  const handleAddToCart = async () => {
    if (!isLoggedIn) {
      openModal('Please log in to add items to your cart. Your cart is saved across sessions.', 'login');
      return;
    }
    if (!cactus) return;
    if (inCart) { router.push('/my-cart'); return; }
    setAdding(true);
    try {
      await addToCart({
        id: cactus.id, name: cactus.name, categoryName: cactus.categoryName,
        price: Number(cactus.basePrice),
        thumbnailUrl: cactus.media.find(m => m.type === 'Image')?.url ?? null,
      });
      showToast(`${cactus.name} added to cart 🛒`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add to cart', 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleBuyNow = async () => {
    if (!isLoggedIn) {
      openModal('Please log in to purchase. Your orders are saved to your account.', 'login');
      return;
    }
    if (!cactus) return;
    try {
      await addToCart({
        id: cactus.id, name: cactus.name, categoryName: cactus.categoryName,
        price: Number(cactus.basePrice),
        thumbnailUrl: cactus.media.find(m => m.type === 'Image')?.url ?? null,
      });
    } catch { /* non-fatal */ }
    router.push('/checkout');
  };

  if (loading) return <div className="max-w-5xl mx-auto"><CactusDetailSkeleton /></div>;

  if (loadError || !cactus) {
    return (
      <div className="max-w-5xl mx-auto py-20 text-center">
        <p className="text-4xl mb-4">🧺</p>
        <p className="font-display text-2xl text-gray-700 dark:text-gray-300 mb-2">
          {loadError ?? 'Product not found'}
        </p>
        <button onClick={() => router.push('/home')}
          className="mt-4 px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700 transition-colors">
          ← Back to shop
        </button>
      </div>
    );
  }

  // Storage tips for this category (fallback to default)
  const careTips = careTipsFor(cactus.categoryName);
  const expiry   = expiryState(cactus.expiryDate);
  const daysLeft = daysUntil(cactus.expiryDate);
  const details  = [
    cactus.packSize   && { label: 'Pack size',        value: cactus.packSize },
    cactus.mfdDate    && { label: 'Manufactured (MFD)', value: formatDate(cactus.mfdDate) },
    cactus.expiryDate && { label: 'Best before / Expiry', value: formatDate(cactus.expiryDate),
                           note: expiry === 'expired' ? 'Expired' : expiry === 'soon' ? (daysLeft === 0 ? 'Expires today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`) : undefined },
    cactus.sku        && { label: 'Product code (SKU)', value: cactus.sku },
  ].filter(Boolean) as { label: string; value: string; note?: string }[];

  return (
    <div className="max-w-5xl mx-auto">

      {/* Back */}
      <button onClick={() => router.back()}
        className="flex items-center gap-2 text-sm text-forest-600 dark:text-forest-400 font-medium mb-6 hover:underline">
        ← Back to shop
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">

        {/* ── Left: Gallery (5-thumbnail strip) ────────────── */}
        <CactusGallery media={cactus.media} name={cactus.name} emoji={categoryEmoji(cactus.categoryName, cactus.name)} />

        {/* ── Right: Info + actions + accordions ───────────── */}
        <div className="flex flex-col gap-4">

          {/* Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="success">{cactus.categoryName}</Badge>
            {auction && <Badge variant="danger" pulse>Live Auction</Badge>}
            {cactus.categoryNameBn && <span lang="bn" className="text-xs text-gray-500 dark:text-gray-400">{cactus.categoryNameBn}</span>}
          </div>

          {/* Name (English + Bengali) */}
          <div>
            <h1 className="font-display text-4xl text-forest-600 dark:text-white leading-tight">
              {cactus.name}
            </h1>
            {cactus.nameBn && (
              <p lang="bn" className="mt-1 text-2xl font-semibold text-gray-700 dark:text-gray-300">{cactus.nameBn}</p>
            )}
          </div>

          {/* Price */}
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl text-terracotta-600 dark:text-terracotta-400">
              {formatPrice(Number(cactus.basePrice))}
            </span>
            <span className="text-sm text-gray-400">{cactus.packSize ? `per ${cactus.packSize}` : 'price'}</span>
          </div>

          {/* Who sells it (the e-commerce rules ask marketplaces to show the seller) */}
          <p className="text-sm text-gray-500 dark:text-gray-400 -mt-2">
            Sold by <span className="font-semibold text-gray-800 dark:text-gray-200">{cactus.sellerName ?? 'Amar Gram'}</span>
            {cactus.sellerName && cactus.sellerCity && <>, {cactus.sellerCity}{cactus.sellerState ? `, ${cactus.sellerState}` : ''}</>}
            {cactus.sellerName && <span className="text-gray-400"> · delivered by Amar Gram</span>}
          </p>
          {cactus.reviewStatus && cactus.reviewStatus !== 'approved' && (
            <p className="text-sm rounded-xl px-4 py-3 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300">
              👀 Preview only: {cactus.reviewStatus === 'pending' ? 'waiting for Amar Gram to review it. Customers cannot see it yet.' : `rejected: ${cactus.reviewNote ?? ''}`}
            </p>
          )}

          {/* Pack, dates and SKU from the inventory */}
          {details.length > 0 && (
            <dl className="grid grid-cols-2 gap-px rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-200 dark:bg-gray-700">
              {details.map(d => (
                <div key={d.label} className="bg-white dark:bg-gray-900 px-4 py-3">
                  <dt className="text-[11px] uppercase tracking-wide text-gray-400">{d.label}</dt>
                  <dd className="text-sm font-semibold text-gray-800 dark:text-gray-100 mt-0.5">
                    {d.value}
                    {d.note && (
                      <span className={cn('ml-2 text-[11px] font-bold px-1.5 py-0.5 rounded',
                        expiry === 'expired' ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300')}>
                        {d.note}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {/* ══════════════════════════════════════════════════
              PANEL A — LIVE AUCTION
          ══════════════════════════════════════════════════ */}
          {auction && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-3 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
                <span>🔨</span>
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Live Auction</span>
              </div>
              <div className="p-5 flex flex-col gap-4">

                {/* Starting / Current */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Starting Price', value: `${formatPrice(Number(auction.startPrice))}`,  red: false },
                    { label: 'Current Bid',    value: `${formatPrice(Number(auction.currentPrice))}`, red: true  },
                  ].map(({ label, value, red }) => (
                    <div key={label} className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 border border-gray-100 dark:border-gray-700">
                      <p className="text-xs text-gray-400 mb-1">{label}</p>
                      <p className={cn('text-xl font-semibold', red ? 'text-red-500' : 'text-gray-900 dark:text-white')}>{value}</p>
                    </div>
                  ))}
                </div>

                {/* Countdown */}
                {!countdown.expired ? (
                  <div>
                    <p className="text-xs text-gray-400 mb-2 uppercase tracking-wider font-medium">Time Remaining</p>
                    <div className="flex gap-2">
                      {[
                        { val: countdown.h, label: 'hrs' },
                        { val: countdown.m, label: 'min' },
                        { val: countdown.s, label: 'sec' },
                      ].map(({ val, label }) => (
                        <div key={label} className="flex-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg py-2 text-center">
                          <span className="block font-display text-2xl text-gray-900 dark:text-white">
                            {String(val).padStart(2, '0')}
                          </span>
                          <span className="text-[10px] text-gray-400 uppercase tracking-widest">{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-red-500 bg-red-50 dark:bg-red-950 rounded-lg px-4 py-3 font-medium">
                    ⏱ This auction has ended.
                  </p>
                )}

                {/* Bid controls */}
                {!countdown.expired && (
                  <div className="flex flex-col gap-3">
                    <select
                      value={selectedBid}
                      onChange={e => setSelectedBid(parseFloat(e.target.value))}
                      className="w-full px-4 py-3 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 cursor-pointer"
                    >
                      {bidOptions.map((v, i) => (
                        <option key={v} value={v}>{formatPrice(v)}{i === 0 ? ' (minimum)' : ''}</option>
                      ))}
                    </select>

                    {!isLoggedIn && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 border border-amber-100 dark:border-amber-900 rounded-lg px-3 py-2 text-center">
                        🔒 Log in to place a bid
                      </p>
                    )}

                    <button
                      onClick={handlePlaceBid}
                      disabled={placing}
                      className="w-full py-3.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      {placing
                        ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Placing bid…</>
                        : isLoggedIn
                          ? `Place Bid of ${formatPrice(selectedBid)}`
                          : `Log In to Bid — ${formatPrice(selectedBid)}`
                      }
                    </button>

                    {bidSuccess && (
                      <div className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg px-4 py-3 text-sm text-green-700 dark:text-green-300">
                        ✓ Bid placed! You are now the highest bidder.
                      </div>
                    )}
                    {bidError && (
                      <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg px-4 py-3 text-sm text-red-600 dark:text-red-400">
                        {bidError}
                      </div>
                    )}
                  </div>
                )}

                {/* Bid history */}
                <div className="border-t border-gray-100 dark:border-gray-800 pt-4">
                  <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Bid History</p>
                  {bidHistory.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-4">No bids yet — be the first!</p>
                  ) : (
                    <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                      {bidHistory.map((bid, idx) => {
                        const av = getAvatar(bid.username);
                        return (
                          <li key={bid.id} className="flex items-center gap-3 py-2.5 first:pt-0">
                            <div className={cn('w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0', av.color)}>
                              {av.initials}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className={cn('text-sm font-medium truncate', idx === 0 ? 'text-forest-700 dark:text-forest-400' : 'text-gray-700 dark:text-gray-300')}>
                                {bid.username}
                                {idx === 0 && (
                                  <span className="ml-2 text-[10px] font-semibold bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300 px-1.5 py-0.5 rounded">
                                    HIGHEST
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-gray-400">{timeAgo(bid.placedAt)}</p>
                            </div>
                            <span className={cn('text-sm font-semibold flex-shrink-0', idx === 0 ? 'text-red-500' : 'text-gray-700 dark:text-gray-300')}>
                              {formatPrice(Number(bid.amount))}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════
              PANEL B — BUY NOW / ADD TO CART
          ══════════════════════════════════════════════════ */}
          {!auction && soldOut && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col gap-4 bg-white dark:bg-gray-900">
              <div className="flex items-center gap-3">
                <span className="inline-block flex-shrink-0 whitespace-nowrap text-xs font-bold uppercase tracking-wide bg-gray-900 dark:bg-gray-700 text-white px-3 py-1 rounded-full">Out of Stock</span>
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {expiry === 'expired' && cactus.inStock !== false && cactus.stockQty !== 0
                    ? 'This batch has passed its expiry date. Fresh stock is on the way.'
                    : 'This one is sold out for now.'}
                </span>
              </div>
              {notifyOn ? (
                <div className="flex flex-col gap-2">
                  <div className="w-full py-3.5 rounded-xl bg-forest-50 dark:bg-forest-950 border border-forest-200 dark:border-forest-800 text-forest-700 dark:text-forest-300 font-semibold text-center">
                    🔔 We&apos;ll email you when it&apos;s back
                  </div>
                  <button onClick={toggleNotify} disabled={notifying} className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 underline self-center">
                    Cancel the alert
                  </button>
                </div>
              ) : (
                <button onClick={toggleNotify} disabled={notifying}
                  className="w-full py-3.5 rounded-xl bg-forest-600 hover:bg-forest-700 disabled:opacity-60 text-white font-bold text-base transition-all flex items-center justify-center gap-2">
                  {notifying ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : '🔔'} Notify Me
                </button>
              )}
              <p className="text-[11px] text-gray-400 text-center">We&apos;ll send one email to your account&apos;s address when it&apos;s back in stock.</p>
            </div>
          )}

          {!auction && !soldOut && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2 text-sm text-forest-600 dark:text-forest-400 font-medium">
                <span className="w-2 h-2 rounded-full bg-forest-500 inline-block" />
                {cactus.stockQty != null && cactus.stockQty <= LOW_STOCK
                  ? <>In stock · <span className="text-amber-600 dark:text-amber-400">only {cactus.stockQty} left</span></>
                  : 'In stock · home delivery'}
              </div>

              {!isLoggedIn && (
                <div className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 border border-amber-100 dark:border-amber-900 rounded-lg px-3 py-2 text-center">
                  🔒 Log in to purchase — your cart and orders are saved to your account
                </div>
              )}

              {/* Add to Cart */}
              <button
                onClick={handleAddToCart}
                disabled={adding}
                className={cn(
                  'w-full py-3.5 rounded-xl font-semibold text-base border-2 transition-all duration-200 flex items-center justify-center gap-2',
                  inCart
                    ? 'border-forest-300 dark:border-forest-700 bg-forest-50 dark:bg-forest-950 text-forest-700 dark:text-forest-300'
                    : 'border-forest-600 text-forest-600 dark:text-forest-400 hover:bg-forest-50 dark:hover:bg-forest-950',
                  adding && 'opacity-70 cursor-wait',
                )}
              >
                {adding ? (
                  <><span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />Adding…</>
                ) : inCart ? (
                  <>✓ In Cart — <span className="underline text-sm cursor-pointer" onClick={e => { e.stopPropagation(); router.push('/my-cart'); }}>View Cart</span></>
                ) : isLoggedIn ? (
                  `Add to Cart — ${formatPrice(Number(cactus.basePrice))}`
                ) : (
                  `Log In to Add — ${formatPrice(Number(cactus.basePrice))}`
                )}
              </button>

              {/* Buy Now */}
              <button
                onClick={handleBuyNow}
                className="w-full py-3.5 rounded-xl bg-terracotta-500 hover:bg-terracotta-600 active:bg-terracotta-700 text-white font-bold text-base transition-all duration-200 shadow-sm hover:shadow-md"
              >
                {isLoggedIn ? 'Buy Now' : 'Log In to Buy'}
              </button>

              {/* Guarantees */}
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-gray-100 dark:border-gray-800">
                {[
                  { icon: '✅', label: 'Quality checked'      },
                  { icon: '📦', label: 'Secure packaging'     },
                  { icon: '🚫', label: 'Non-refundable'       },
                ].map(({ icon, label }) => (
                  <div key={label} className="flex flex-col items-center gap-1 text-center">
                    <span className="text-lg">{icon}</span>
                    <span className="text-[10px] text-gray-400 leading-tight">{label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Non-refundable notice (every product) */}
          <div className="flex items-start gap-2.5 rounded-xl border border-terracotta-200 dark:border-terracotta-900 bg-terracotta-50 dark:bg-terracotta-950/40 px-4 py-3">
            <span className="text-base leading-5">🚫</span>
            <p className="text-xs text-terracotta-800 dark:text-terracotta-200 leading-relaxed">
              <strong>Non-refundable product.</strong> All Amar Gram products are non-refundable. You can cancel an order until it leaves the shop.
            </p>
          </div>

          {/* ══════════════════════════════════════════════════
              ACCORDIONS — Description + Care Tips
              Shown below the action panel, matching the screenshot
          ══════════════════════════════════════════════════ */}
          <div className="mt-2">

            {/* Description accordion — closed by default */}
            <Accordion title="Description" defaultOpen={false}>
              <p className="text-[15px] text-gray-500 dark:text-gray-400 leading-relaxed pb-2">
                {cactus.description ?? 'No description available for this product yet.'}
              </p>
            </Accordion>

            {/* Care Tips accordion — open by default */}
            <Accordion title="Storage Tips" icon="🧺" defaultOpen={false}>
              <div className="flex flex-col gap-4 pb-2">
                {careTips.map(({ icon, title, detail }) => (
                  <div key={title} className="flex gap-3">
                    <span className="text-xl flex-shrink-0 mt-0.5">{icon}</span>
                    <div>
                      <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-0.5">{title}</p>
                      <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">{detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Accordion>

          </div>
        </div>
      </div>

      {/* Related, recently viewed, categories */}
      <ProductExtras product={cactus} />
    </div>
  );
}
