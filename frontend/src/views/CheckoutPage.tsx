'use client';

// src/views/CheckoutPage.tsx
// Two steps: delivery address → review & pay.
// Before the review step the address is checked against the delivery area
// (we deliver within 40 km of the nursery). The customer can also share their
// current location instead of relying on the typed address. The server repeats
// the same check when the order is placed.
// Payment happens in Razorpay's own secure window (UPI / Google Pay, cards,
// netbanking, wallets). This page never sees card numbers or UPI PINs.
// The server calculates the real total from database prices; the numbers
// shown here are an estimate using the same rules (GET /api/config).

import { useEffect, useState } from 'react';
import { useRouter }            from 'next/navigation';
import { useAuth }              from '../context/AuthContext';
import { useAuthModal }         from '../context/AuthModalContext';
import { useCart, type CartItem } from '../context/CartContext';
import { useToast }             from '../context/ToastContext';
import { useStoreConfig, estimateTotals } from '../hooks/useStoreConfig';
import { formatPrice }          from '../utils/money';
import { payWithRazorpay }      from '../utils/razorpay';
import { cn }                   from '../utils/cn';
import { jsonFetch, ApiError }  from '../utils/http';

// ── Types ─────────────────────────────────────────────────────
interface Address {
  firstName: string; lastName:  string;
  email:     string; phone:     string;
  line1:     string; line2:     string;
  city:      string; state:     string;
  zip:       string; country:   string;
}

type Step = 'address' | 'review';

interface AreaCheck { checked: boolean; ok: boolean; distanceKm: number | null; radiusKm: number; message: string; source: string | null }

const EMPTY_ADDRESS: Address = {
  firstName: '', lastName: '', email: '', phone: '',
  line1: '', line2: '', city: '', state: '', zip: '', country: 'IN',
};

// ── Step bar ──────────────────────────────────────────────────
function StepBar({ current }: { current: Step }) {
  const steps = [
    { key: 'address' as Step, label: 'Delivery',     icon: '📍' },
    { key: 'review'  as Step, label: 'Review & Pay', icon: '💳' },
  ];
  const idx = steps.findIndex(s => s.key === current);
  return (
    <div className="flex items-center gap-0 mb-8 max-w-md">
      {steps.map((step, i) => (
        <div key={step.key} className="flex items-center flex-1 last:flex-none">
          <div className="flex flex-col items-center gap-1.5">
            <div className={cn(
              'w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all',
              i < idx   ? 'bg-forest-600 border-forest-600 text-white'
              : i===idx ? 'bg-white dark:bg-gray-900 border-forest-600 text-forest-600'
              :           'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-400',
            )}>
              {i < idx ? '✓' : step.icon}
            </div>
            <span className={cn(
              'text-xs font-medium whitespace-nowrap',
              i === idx ? 'text-forest-600 dark:text-forest-400' : 'text-gray-400',
            )}>
              {step.label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div className={cn(
              'flex-1 h-0.5 mx-2 mb-5 rounded',
              i < idx ? 'bg-forest-600' : 'bg-gray-200 dark:bg-gray-700',
            )} />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Field wrapper ─────────────────────────────────────────────
function Field({ label, error, children }: {
  label: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
      {children}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

const inputCls = (err?: string) => cn(
  'w-full px-3 py-2.5 text-sm border rounded-lg bg-white dark:bg-gray-900',
  'text-gray-900 dark:text-gray-100 placeholder:text-gray-400',
  'focus:outline-none focus:ring-2 focus:ring-forest-500 transition-colors',
  err ? 'border-red-400' : 'border-gray-200 dark:border-gray-700',
);

// ── Main component ────────────────────────────────────────────
export function CheckoutPage() {
  const router                = useRouter();
  const { user, isLoggedIn, loading: authLoading } = useAuth();
  const { openModal }         = useAuthModal();
  const { items, clearCart }  = useCart();
  const { showToast }         = useToast();
  const config                = useStoreConfig();

  const [step,     setStep]     = useState<Step>('address');
  const [address,  setAddress]  = useState<Address>(EMPTY_ADDRESS);
  const [addrErr,  setAddrErr]  = useState<Partial<Record<keyof Address, string>>>({});
  const [placing,  setPlacing]  = useState(false);
  const [apiError, setApiError] = useState('');
  // Delivery area: optional GPS position and the latest check result
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [area,     setArea]     = useState<AreaCheck | null>(null);
  const [areaErr,  setAreaErr]  = useState('');
  // Once the order is created the cart is emptied; keep showing what was ordered
  // while the Razorpay window is open.
  const [snapshot, setSnapshot] = useState<CartItem[] | null>(null);

  const shownItems = snapshot ?? items;
  const subtotal   = shownItems.reduce((s, i) => s + i.price * i.quantity, 0);
  const { shipping, tax, total } = estimateTotals(subtotal, config);
  const paymentsReady = config.onlinePayments;

  // A changed address needs a new delivery check
  useEffect(() => { setArea(null); setAreaErr(''); }, [address.line1, address.city, address.state, address.zip]);

  // ── Guard: must be logged in to checkout ─────────────────
  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      openModal('Please log in to complete your purchase. Your cart will be saved.', 'login');
    }
  }, [isLoggedIn, authLoading]);

  // ── Empty cart ────────────────────────────────────────────
  if (shownItems.length === 0) {
    return (
      <div className="max-w-3xl mx-auto text-center py-20">
        <p className="text-4xl mb-4">🛒</p>
        <p className="font-display text-2xl text-gray-700 dark:text-gray-300 mb-2">Your cart is empty</p>
        <button
          onClick={() => router.push('/home')}
          className="mt-4 px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700 transition-colors"
        >
          Browse Collection
        </button>
      </div>
    );
  }

  // ── Validation ────────────────────────────────────────────
  const validateAddress = () => {
    const e: typeof addrErr = {};
    if (!address.firstName.trim()) e.firstName = 'Required';
    if (!address.lastName.trim())  e.lastName  = 'Required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.email)) e.email = 'Valid email required';
    if (address.phone.trim() && !/^\+?[\d\s-]{10,15}$/.test(address.phone.trim())) e.phone = 'Enter a valid phone number';
    if (!address.line1.trim())     e.line1     = 'Required';
    if (!address.city.trim())      e.city      = 'Required';
    if (!address.state.trim())     e.state     = 'Required';
    if (!address.zip.trim())       e.zip       = 'Required';
    setAddrErr(e);
    return Object.keys(e).length === 0;
  };

  // ── "Use my current location" (browser GPS) ───────────────
  const shareMyLocation = () => {
    if (!navigator.geolocation) { showToast('Your browser cannot share its location. Please type the address.', 'error'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setArea(null); setAreaErr('');
        setLocating(false);
        showToast('📍 Location added. We will deliver to this spot.', 'info');
      },
      err => {
        setLocating(false);
        showToast(err.code === err.PERMISSION_DENIED ? 'Location permission was denied. Please type the address instead.' : 'Could not get your location. Please type the address.', 'error');
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  };

  // ── Address → delivery check → review ─────────────────────
  const goToReview = async () => {
    if (!validateAddress()) return;
    setAreaErr('');
    if (!config.deliveryCheck) { setStep('review'); return; }
    setChecking(true);
    try {
      const result = await jsonFetch<AreaCheck>('/api/delivery/check', {
        method: 'POST',
        json: { address: { line1: address.line1, city: address.city, state: address.state, zip: address.zip }, location },
      });
      setArea(result);
      if (result.ok) setStep('review');
      else setAreaErr(result.message);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) openModal('Please log in to continue to payment.', 'login');
      else setAreaErr(err instanceof Error ? err.message : 'Could not check the delivery area. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  // ── Place order, then pay with Razorpay ───────────────────
  const handlePlaceOrder = async () => {
    if (!isLoggedIn || !user) {
      openModal('Please log in to place your order.', 'login');
      return;
    }

    setPlacing(true);
    setApiError('');
    let orderId: number | null = null;

    try {
      // Only WHAT to buy is sent. The user comes from the login cookie and the
      // prices/totals are calculated by the server from the database.
      const res = await fetch('/api/orders', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod: 'razorpay',
          address: {
            firstName: address.firstName.trim(), lastName: address.lastName.trim(),
            email: address.email.trim(), phone: address.phone.trim() || null,
            line1: address.line1.trim(), line2: address.line2.trim() || null,
            city: address.city.trim(), state: address.state.trim(),
            zip: address.zip.trim(), country: address.country,
          },
          items: items.map(item => ({ cactusId: item.id, quantity: item.quantity })),
          location,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok && body.code === 'OUTSIDE_DELIVERY_AREA') {
        setAreaErr(body.error); setArea(null); setStep('address');
        return;
      }
      if (!res.ok) throw new Error(body.error ?? `Server error ${res.status}`);

      // The order now holds the items, so the cart can be emptied.
      orderId = body.id as number;
      setSnapshot([...items]);
      await clearCart();

      const outcome = await payWithRazorpay(body.id, body.razorpay);
      if (outcome === 'paid') showToast('Payment successful! Thank you 🌸');
      else showToast('Payment not completed. You can pay any time from your order page.', 'error');
      router.push(`/order-confirmed?id=${body.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to place order. Please try again.';
      showToast(msg, 'error');
      if (orderId) router.push(`/order-confirmed?id=${orderId}`);   // order exists: show it with "Pay now"
      else setApiError(msg);
    } finally {
      setPlacing(false);
    }
  };

  // ── Order summary sidebar ─────────────────────────────────
  const OrderSummary = () => (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 sticky top-4">
      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Order Summary</p>
      <div className="flex flex-col gap-2 mb-4 max-h-52 overflow-y-auto">
        {shownItems.map(item => (
          <div key={item.id} className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-forest-50 dark:bg-forest-950 flex items-center justify-center flex-shrink-0 overflow-hidden">
              {item.thumbnailUrl
                ? <img src={item.thumbnailUrl} alt={item.name} className="w-full h-full object-cover rounded-lg" />
                : <span>🪴</span>}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{item.name}</p>
              <p className="text-[11px] text-gray-400">Qty: {item.quantity}</p>
            </div>
            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex-shrink-0">
              {formatPrice(item.price * item.quantity)}
            </p>
          </div>
        ))}
      </div>

      <div className="border-t border-gray-100 dark:border-gray-800 pt-3 flex flex-col gap-1.5 text-sm">
        <div className="flex justify-between text-gray-500 dark:text-gray-400">
          <span>Subtotal</span><span>{formatPrice(subtotal)}</span>
        </div>
        <div className="flex justify-between text-gray-500 dark:text-gray-400">
          <span>Shipping</span>
          <span className={shipping === 0 ? 'text-forest-600 dark:text-forest-400' : ''}>
            {shipping === 0 ? 'Free' : formatPrice(shipping)}
          </span>
        </div>
        {config.taxRate > 0 && (
          <div className="flex justify-between text-gray-500 dark:text-gray-400">
            <span>Tax ({Math.round(config.taxRate * 1000) / 10}%)</span><span>{formatPrice(tax)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-gray-900 dark:text-white border-t border-gray-100 dark:border-gray-800 pt-2 mt-1">
          <span>Total</span><span>{formatPrice(total)}</span>
        </div>
        {shipping > 0 && (
          <p className="text-[11px] text-gray-400 mt-1">Free shipping on orders of {formatPrice(config.shippingFreeFrom)} or more.</p>
        )}
      </div>

      {user && (
        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center gap-2">
          <div className="w-6 h-6 rounded-full bg-forest-600 text-white flex items-center justify-center text-[10px] font-bold flex-shrink-0">
            {user.username.slice(0, 2).toUpperCase()}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
            Ordering as <span className="font-medium text-gray-700 dark:text-gray-300">{user.username}</span>
          </p>
        </div>
      )}
    </div>
  );

  // ── Render ────────────────────────────────────────────────
  return (
    <div className="max-w-5xl mx-auto">
      <button
        onClick={() => router.push('/my-cart')}
        className="flex items-center gap-2 text-sm text-forest-600 dark:text-forest-400 font-medium mb-6 hover:underline"
      >
        ← Back to Cart
      </button>

      <h1 className="font-display text-3xl text-forest-600 dark:text-white mb-6">Checkout</h1>

      <StepBar current={step} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">

          {/* ── STEP 1: Address ─── */}
          {step === 'address' && (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <h2 className="font-display text-xl text-gray-900 dark:text-white">Delivery Address</h2>
                <button type="button" onClick={shareMyLocation} disabled={locating}
                  className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                    location ? 'border-forest-300 bg-forest-50 text-forest-700 dark:border-forest-700 dark:bg-forest-950 dark:text-forest-300'
                             : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800')}>
                  {locating ? <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" /> : '📍'}
                  {location ? 'Using your current location' : 'Use my current location'}
                </button>
              </div>
              {config.deliveryCheck && (
                <p className="text-xs text-gray-500 dark:text-gray-400 -mt-3 mb-4">
                  🚚 We deliver within {config.deliveryRadiusKm} km of Pushpayan Nursery. Your address is checked before payment.
                </p>
              )}
              <div className="grid grid-cols-2 gap-4">
                <Field label="First Name" error={addrErr.firstName}>
                  <input className={inputCls(addrErr.firstName)} placeholder="Priya" autoComplete="given-name"
                    value={address.firstName} onChange={e => setAddress({ ...address, firstName: e.target.value })} />
                </Field>
                <Field label="Last Name" error={addrErr.lastName}>
                  <input className={inputCls(addrErr.lastName)} placeholder="Sharma" autoComplete="family-name"
                    value={address.lastName} onChange={e => setAddress({ ...address, lastName: e.target.value })} />
                </Field>
                <Field label="Email" error={addrErr.email}>
                  <input type="email" className={inputCls(addrErr.email)} placeholder="priya@example.com" autoComplete="email"
                    value={address.email} onChange={e => setAddress({ ...address, email: e.target.value })} />
                </Field>
                <Field label="Mobile (optional)" error={addrErr.phone}>
                  <input type="tel" className={inputCls(addrErr.phone)} placeholder="+91 98765 43210" autoComplete="tel"
                    value={address.phone} onChange={e => setAddress({ ...address, phone: e.target.value })} />
                </Field>
                <div className="col-span-2">
                  <Field label="Address Line 1" error={addrErr.line1}>
                    <input className={inputCls(addrErr.line1)} placeholder="12 MG Road" autoComplete="address-line1"
                      value={address.line1} onChange={e => setAddress({ ...address, line1: e.target.value })} />
                  </Field>
                </div>
                <div className="col-span-2">
                  <Field label="Address Line 2 (optional)">
                    <input className={inputCls()} placeholder="Flat, floor, landmark…" autoComplete="address-line2"
                      value={address.line2} onChange={e => setAddress({ ...address, line2: e.target.value })} />
                  </Field>
                </div>
                <Field label="City" error={addrErr.city}>
                  <input className={inputCls(addrErr.city)} placeholder="Bengaluru" autoComplete="address-level2"
                    value={address.city} onChange={e => setAddress({ ...address, city: e.target.value })} />
                </Field>
                <Field label="State" error={addrErr.state}>
                  <input className={inputCls(addrErr.state)} placeholder="Karnataka" autoComplete="address-level1"
                    value={address.state} onChange={e => setAddress({ ...address, state: e.target.value })} />
                </Field>
                <Field label="PIN Code" error={addrErr.zip}>
                  <input className={inputCls(addrErr.zip)} placeholder="560001" autoComplete="postal-code" inputMode="numeric"
                    value={address.zip} onChange={e => setAddress({ ...address, zip: e.target.value })} />
                </Field>
                <Field label="Country">
                  <input className={cn(inputCls(), 'bg-gray-50 dark:bg-gray-800')} value="India" readOnly aria-readonly />
                </Field>
              </div>
              {areaErr && (
                <div role="alert" className="mt-5 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-xl p-4 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
                  <span className="text-base flex-shrink-0">🚫</span>
                  <span>{areaErr}</span>
                </div>
              )}
              <div className="flex justify-end mt-6">
                <button onClick={goToReview} disabled={checking}
                  className="px-8 py-3 bg-forest-600 hover:bg-forest-700 disabled:opacity-60 text-white rounded-xl font-semibold transition-colors flex items-center gap-2">
                  {checking ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Checking delivery area…</> : <>Review &amp; Pay →</>}
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 2: Review & pay ─── */}
          {step === 'review' && (
            <div className="flex flex-col gap-4">

              {/* Address summary */}
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">📍 Delivery Address</p>
                  <button onClick={() => setStep('address')} disabled={placing}
                    className="text-xs text-forest-600 dark:text-forest-400 hover:underline">Edit</button>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                  {address.firstName} {address.lastName}<br />
                  {address.line1}{address.line2 ? `, ${address.line2}` : ''}<br />
                  {address.city}, {address.state} {address.zip} · India<br />
                  <span className="text-xs">{address.email}{address.phone ? ` · ${address.phone}` : ''}</span>
                </p>
                {area?.checked && area.ok && (
                  <p className="mt-3 text-xs font-medium text-forest-700 dark:text-forest-300 bg-forest-50 dark:bg-forest-950 border border-forest-100 dark:border-forest-900 rounded-lg px-3 py-2">
                    ✅ {area.message}
                  </p>
                )}
              </div>

              {/* Payment */}
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">💳 Payment</p>
                {paymentsReady || !config.loaded ? (
                  <>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Pay securely with <strong>Razorpay</strong>: UPI (Google Pay, PhonePe, Paytm), cards,
                      netbanking or wallets. A secure payment window opens when you click Pay.
                    </p>
                    <p className="text-[11px] text-gray-400 mt-2">🔒 Your card and UPI details go straight to Razorpay, never to Pushpayan.</p>
                  </>
                ) : (
                  <p className="text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                    ⚠️ Online payments aren&apos;t set up yet, so orders can&apos;t be placed right now. Please try again later.
                  </p>
                )}
              </div>

              {/* Items */}
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">🪴 Items ({shownItems.length})</p>
                <div className="flex flex-col gap-3">
                  {shownItems.map(item => (
                    <div key={item.id} className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-forest-50 dark:bg-forest-950 flex items-center justify-center flex-shrink-0 overflow-hidden">
                        {item.thumbnailUrl
                          ? <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover rounded-lg" />
                          : <span>🪴</span>}
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{item.name}</p>
                        <p className="text-xs text-gray-400">Qty: {item.quantity} × {formatPrice(item.price)}</p>
                      </div>
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                        {formatPrice(item.price * item.quantity)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {apiError && (
                <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-xl p-4 text-sm text-red-600 dark:text-red-400 flex items-start gap-2">
                  <span className="text-base flex-shrink-0">⚠️</span>
                  <span>{apiError}</span>
                </div>
              )}

              <p className="text-[11px] text-gray-400 dark:text-gray-500 text-center leading-relaxed">
                🚫 All products are non-refundable. You can cancel an order until it leaves the nursery.<br />
                By placing your order you agree to Pushpayan Nursery&apos;s Terms of Service and Privacy Policy.
              </p>

              <div className="flex justify-between">
                <button onClick={() => setStep('address')} disabled={placing}
                  className="px-6 py-3 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 rounded-xl font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                  ← Back
                </button>
                <button
                  onClick={handlePlaceOrder}
                  disabled={placing || !isLoggedIn || (config.loaded && !paymentsReady)}
                  className="px-8 py-3 bg-terracotta-500 hover:bg-terracotta-600 disabled:opacity-60 text-white rounded-xl font-bold transition-all flex items-center gap-2"
                >
                  {placing
                    ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Processing…</>
                    : `Pay ${formatPrice(total)}`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Order summary sidebar */}
        <div><OrderSummary /></div>
      </div>
    </div>
  );
}
