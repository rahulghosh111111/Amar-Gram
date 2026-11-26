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

// ── Care tips by category (same text as the mobile app) ─────────────────────────────────
const CARE_TIPS: Record<string, { icon: string; title: string; detail: string }[]> = {
  default: [
    { icon: "💧", title: "Watering", detail: "Water when the top 2–3 cm of soil feels dry, and water deeply so it reaches the roots. Empty any water left standing in the saucer." },
    { icon: "☀️", title: "Light", detail: "Most plants grow best with plenty of bright light. Check the label to see whether your plant prefers full sun or partial shade." },
    { icon: "🪴", title: "Soil", detail: "Use a fresh, well-draining potting mix with some compost or vermicompost mixed in." },
    { icon: "🌱", title: "Feeding", detail: "Feed once a month in the growing season with vermicompost or a balanced fertiliser." },
    { icon: "🐛", title: "Pests", detail: "Look under the leaves every week. Spray neem oil (5 ml per litre of water) at the first sign of insects." },
  ],
  "Flowering & Ornamental Plants": [
    { icon: "💧", title: "Watering", detail: "Water when the top 2–3 cm of soil is dry: usually every 1–2 days in summer and every 3–4 days in winter. Water at the base, not over the flowers." },
    { icon: "☀️", title: "Light", detail: "Most flowering plants need 5–6 hours of direct sun a day to bloom well. Roses and hibiscus flower best in full morning sun." },
    { icon: "✂️", title: "Deadheading", detail: "Pinch off faded flowers regularly so the plant keeps making new buds instead of seeds." },
    { icon: "🌱", title: "Feeding", detail: "Feed every 2–3 weeks in the growing season with a bloom booster or diluted vermicompost tea." },
    { icon: "🐛", title: "Pests", detail: "Check under the leaves for aphids and mealybugs. Spray neem oil (5 ml per litre of water) every 10–15 days to keep them away." },
  ],
  "Fruit & Timber Saplings": [
    { icon: "⛏️", title: "Planting", detail: "Dig a pit about 60 × 60 × 60 cm, mix the soil with 10–15 kg of well-rotted manure, and plant at the same depth as in the nursery bag. Keep the graft joint above the soil." },
    { icon: "💧", title: "Watering", detail: "Water young saplings 2–3 times a week in the first year (daily in peak summer), then deeply once a week once established. Don't let water stand around the stem." },
    { icon: "☀️", title: "Light", detail: "Plant in full sun. Fruit trees need 6–8 hours of direct sunlight a day to flower and fruit well." },
    { icon: "✂️", title: "Pruning", detail: "Remove any shoots that sprout below the graft joint as soon as you see them. Shape the young tree with light pruning after the monsoon." },
    { icon: "🌱", title: "Feeding", detail: "Add manure or compost at the start of the monsoon and again after it. Grafted fruit trees usually start fruiting in 2–4 years." },
  ],
  "Indoor & Air-Purifying Plants": [
    { icon: "💧", title: "Watering", detail: "Water only when the top 3–5 cm of soil is dry: about once a week for most houseplants, every 2–3 weeks for succulents. Overwatering is the most common problem." },
    { icon: "☀️", title: "Light", detail: "Bright, indirect light near a window is ideal. Keep them out of harsh afternoon sun through glass, which can scorch the leaves." },
    { icon: "🌡️", title: "Temperature", detail: "Keep between 18–30°C, away from AC vents, heaters and cold draughts." },
    { icon: "🧽", title: "Cleaning", detail: "Wipe the dust off the leaves every couple of weeks so the plant can breathe and keep cleaning the air." },
    { icon: "🪴", title: "Repotting", detail: "Repot once a year in spring into a pot one size larger, with a drainage hole." },
  ],
  "Pots & Planters": [
    { icon: "💦", title: "Drainage", detail: "Make sure the pot has a drainage hole. A layer of pebbles or broken clay pieces at the bottom stops the hole from blocking." },
    { icon: "📏", title: "Picking a size", detail: "Choose a pot 3–5 cm wider than the plant's root ball. A pot that's too big holds extra water and can rot the roots." },
    { icon: "🏺", title: "Clay pots", detail: "Terracotta breathes and dries quickly, which suits succulents and herbs. Soak a new clay pot in water for an hour before planting." },
    { icon: "☀️", title: "Plastic pots", detail: "Keep plastic pots out of harsh all-day sun so they don't fade or turn brittle." },
    { icon: "🧼", title: "Cleaning", detail: "Wash pots with mild soapy water before reusing them, and use a saucer indoors (empty it 30 minutes after watering)." },
  ],
  "Gardening Supplies": [
    { icon: "🪴", title: "Potting mix", detail: "Use it as it comes for most plants. For succulents, mix one part sand or perlite with two parts potting mix." },
    { icon: "🌾", title: "Manure & vermicompost", detail: "Mix 1–2 handfuls into the top soil of a medium pot once a month in the growing season, then water well." },
    { icon: "🌱", title: "Fertiliser", detail: "Always follow the dose on the pack: too much fertiliser burns the roots. Apply it to moist soil, never to a dry plant." },
    { icon: "🧤", title: "Tools", detail: "Clean and dry your tools after use and oil the blades now and then to stop rust. Wear gloves when handling fertiliser." },
    { icon: "📦", title: "Storage", detail: "Keep bags sealed in a cool, dry place, away from children and pets." },
  ],
};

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
        <p className="text-4xl mb-4">🪴</p>
        <p className="font-display text-2xl text-gray-700 dark:text-gray-300 mb-2">
          {loadError ?? 'Product not found'}
        </p>
        <button onClick={() => router.push('/home')}
          className="mt-4 px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700 transition-colors">
          ← Back to Collection
        </button>
      </div>
    );
  }

  // Care tips for this category (fallback to default)
  const careTips = CARE_TIPS[cactus.categoryName] ?? CARE_TIPS.default;

  return (
    <div className="max-w-5xl mx-auto">

      {/* Back */}
      <button onClick={() => router.back()}
        className="flex items-center gap-2 text-sm text-forest-600 dark:text-forest-400 font-medium mb-6 hover:underline">
        ← Back to Collection
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">

        {/* ── Left: Gallery (5-thumbnail strip) ────────────── */}
        <CactusGallery media={cactus.media} name={cactus.name} emoji={categoryEmoji(cactus.categoryName)} />

        {/* ── Right: Info + actions + accordions ───────────── */}
        <div className="flex flex-col gap-4">

          {/* Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="success">{cactus.categoryName}</Badge>
            {auction && <Badge variant="danger" pulse>Live Auction</Badge>}
            <span className="text-xs text-gray-400 dark:text-gray-500">ID #{cactus.id}</span>
          </div>

          {/* Name */}
          <h1 className="font-display text-4xl text-forest-600 dark:text-white leading-tight">
            {cactus.name}
          </h1>

          {/* Price */}
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl text-terracotta-600 dark:text-terracotta-400">
              {formatPrice(Number(cactus.basePrice))}
            </span>
            <span className="text-sm text-gray-400">base price</span>
          </div>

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
          {!auction && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2 text-sm text-forest-600 dark:text-forest-400 font-medium">
                <span className="w-2 h-2 rounded-full bg-forest-500 inline-block" />
                In stock — ships within 3 business days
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
                  { icon: '🌿', label: 'Live plant guarantee' },
                  { icon: '📦', label: 'Secure packaging'     },
                  { icon: '↩️', label: '7-day returns'        },
                ].map(({ icon, label }) => (
                  <div key={label} className="flex flex-col items-center gap-1 text-center">
                    <span className="text-lg">{icon}</span>
                    <span className="text-[10px] text-gray-400 leading-tight">{label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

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
            <Accordion title="Care Tips" icon="🌱" defaultOpen={true}>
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
    </div>
  );
}
