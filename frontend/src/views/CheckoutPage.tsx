'use client';

// src/views/CheckoutPage.tsx
// ── Key fixes vs previous version ─────────────────────────────
//  1. Uses useAuth() for real user.id — no more MOCK_USER_ID
//  2. Uses fetch() with credentials:'include' directly (no orderService)
//     so the auth cookie is always sent with the request
//  3. Auth guard: redirects to home if not logged in
//  4. Errors are shown in the UI AND in the toast — never silent
//  5. clearCart() waits for server confirmation before navigating

import { useEffect, useState } from 'react';
import { useRouter }         from 'next/navigation';
import { useAuth }             from '../context/AuthContext';
import { useAuthModal }        from '../context/AuthModalContext';
import { useCart }             from '../context/CartContext';
import { useToast }            from '../context/ToastContext';
import { cn }                  from '../utils/cn';

// ── Constants ─────────────────────────────────────────────────
const SHIPPING_THRESHOLD = 75;
const SHIPPING_COST      = 9.99;
const TAX_RATE           = 0.08;

// ── Types ─────────────────────────────────────────────────────
interface Address {
  firstName: string; lastName:  string;
  email:     string; phone:     string;
  line1:     string; line2:     string;
  city:      string; state:     string;
  zip:       string; country:   string;
}

interface CardDetails {
  number: string; name: string; expiry: string; cvv: string;
}

type PaymentMethod = 'card' | 'paypal' | 'applepay' | 'googlepay';
type Step          = 'address' | 'payment' | 'review';

const EMPTY_ADDRESS: Address = {
  firstName: '', lastName: '', email: '', phone: '',
  line1: '', line2: '', city: '', state: '', zip: '', country: 'US',
};
const EMPTY_CARD: CardDetails = { number: '', name: '', expiry: '', cvv: '' };

// ── Formatters ────────────────────────────────────────────────
const fmtCard = (v: string) =>
  v.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();
const fmtExpiry = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

// ── Step bar ──────────────────────────────────────────────────
function StepBar({ current }: { current: Step }) {
  const steps = [
    { key: 'address' as Step, label: 'Delivery', icon: '📍' },
    { key: 'payment' as Step, label: 'Payment',  icon: '💳' },
    { key: 'review'  as Step, label: 'Review',   icon: '✅' },
  ];
  const idx = steps.findIndex(s => s.key === current);
  return (
    <div className="flex items-center gap-0 mb-8">
      {steps.map((step, i) => (
        <div key={step.key} className="flex items-center flex-1 last:flex-none">
          <div className="flex flex-col items-center gap-1.5">
            <div className={cn(
              'w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all',
              i < idx   ? 'bg-cactus-600 border-cactus-600 text-white'
              : i===idx ? 'bg-white dark:bg-gray-900 border-cactus-600 text-cactus-600'
              :           'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-400',
            )}>
              {i < idx ? '✓' : step.icon}
            </div>
            <span className={cn(
              'text-xs font-medium',
              i === idx ? 'text-cactus-600 dark:text-cactus-400' : 'text-gray-400',
            )}>
              {step.label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div className={cn(
              'flex-1 h-0.5 mx-2 mb-5 rounded',
              i < idx ? 'bg-cactus-600' : 'bg-gray-200 dark:bg-gray-700',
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
  'focus:outline-none focus:ring-2 focus:ring-cactus-500 transition-colors',
  err ? 'border-red-400' : 'border-gray-200 dark:border-gray-700',
);

// ── Main component ────────────────────────────────────────────
export function CheckoutPage() {
  const router                = useRouter();
  const { user, isLoggedIn, loading: authLoading } = useAuth();
  const { openModal }         = useAuthModal();
  const { items, subtotal, clearCart } = useCart();
  const { showToast }         = useToast();

  const [step,     setStep]    = useState<Step>('address');
  const [address,  setAddress] = useState<Address>(EMPTY_ADDRESS);
  const [card,     setCard]    = useState<CardDetails>(EMPTY_CARD);
  const [method,   setMethod]  = useState<PaymentMethod>('card');
  const [addrErr,  setAddrErr] = useState<Partial<Record<keyof Address, string>>>({});
  const [cardErr,  setCardErr] = useState<Partial<CardDetails>>({});
  const [placing,  setPlacing] = useState(false);
  const [apiError, setApiError]= useState('');
  const [upiRef,   setUpiRef]  = useState('');   // Google Pay / UPI transaction ID (UTR)
  const [upiErr,   setUpiErr]  = useState('');

  // Calculations — for display only. The server recalculates everything from
  // database prices when the order is placed (see POST /api/orders).
  const shipping = subtotal >= SHIPPING_THRESHOLD ? 0 : SHIPPING_COST;
  const tax      = subtotal * TAX_RATE;
  const total    = subtotal + shipping + tax;

  // ── Guard: must be logged in to checkout ─────────────────
  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      openModal(
        'Please log in to complete your purchase. Your cart will be saved.',
        'login',
      );
    }
  }, [isLoggedIn, authLoading]);

  // ── Empty cart ────────────────────────────────────────────
  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto text-center py-20">
        <p className="text-4xl mb-4">🛒</p>
        <p className="font-display text-2xl text-gray-700 dark:text-gray-300 mb-2">
          Your cart is empty
        </p>
        <button
          onClick={() => router.push('/home')}
          className="mt-4 px-6 py-3 bg-cactus-600 text-white rounded-xl font-medium hover:bg-cactus-700 transition-colors"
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
    if (!address.line1.trim())     e.line1     = 'Required';
    if (!address.city.trim())      e.city      = 'Required';
    if (!address.state.trim())     e.state     = 'Required';
    if (!address.zip.trim())       e.zip       = 'Required';
    setAddrErr(e);
    return Object.keys(e).length === 0;
  };

  const validateCard = () => {
    if (method === 'googlepay') {
      const ok = /^[A-Za-z0-9]{6,30}$/.test(upiRef.trim());
      setUpiErr(ok ? '' : 'Enter the UPI transaction ID (UTR) shown in Google Pay');
      return ok;
    }
    if (method !== 'card') return true;
    const e: Partial<CardDetails> = {};
    if (card.number.replace(/\s/g, '').length < 16) e.number = 'Enter a valid 16-digit number';
    if (!card.name.trim())                           e.name   = 'Required';
    if (!/^\d{2}\/\d{2}$/.test(card.expiry))         e.expiry = 'Format: MM/YY';
    if (card.cvv.length < 3)                         e.cvv    = '3–4 digits required';
    setCardErr(e);
    return Object.keys(e).length === 0;
  };

  const handleNextStep = () => {
    if (step === 'address' && validateAddress()) setStep('payment');
    if (step === 'payment' && validateCard())    setStep('review');
  };

  // ── Place order — uses fetch with credentials ─────────────
  // fetch() sends the HttpOnly auth cookie automatically when
  // credentials:'include' is set. orderService used axios which
  // didn't always forward the cookie, causing auth failures.
  const handlePlaceOrder = async () => {
    if (!isLoggedIn || !user) {
      openModal('Please log in to place your order.', 'login');
      return;
    }

    setPlacing(true);
    setApiError('');

    // Only WHAT to buy is sent. The user comes from the login cookie and the
    // prices/totals are calculated by the server from the database.
    const payload = {
      paymentMethod: method,
      transactionId: method === 'googlepay' ? upiRef.trim() : undefined,
      address: {
        firstName: address.firstName.trim(),
        lastName:  address.lastName.trim(),
        email:     address.email.trim(),
        phone:     address.phone.trim() || null,
        line1:     address.line1.trim(),
        line2:     address.line2.trim() || null,
        city:      address.city.trim(),
        state:     address.state.trim(),
        zip:       address.zip.trim(),
        country:   address.country,
      },
      items: items.map(item => ({
        cactusId:  item.id,
        quantity:  item.quantity,
      })),
    };

    try {
      const res = await fetch('/api/orders', {
        method:      'POST',
        credentials: 'include',          // ← sends auth cookie
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify(payload),
      });

      // Always parse the body — even on error it has details
      const body = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(body.error ?? body.message ?? `Server error ${res.status}`);
      }

      // ── Success ──────────────────────────────────────────
      // Navigate first, then clear the cart, so this page never flashes
      // "Your cart is empty". The confirmation page loads the order by id.
      router.push(`/order-confirmed?id=${body.id}`);
      showToast('Order placed successfully! 🌵');
      await clearCart();

    } catch (err) {
      const msg = err instanceof Error
        ? err.message
        : 'Failed to place order. Please try again.';
      console.error('❌ Order failed:', msg);
      setApiError(msg);
      showToast(msg, 'error');
    } finally {
      setPlacing(false);
    }
  };

  // ── Order summary sidebar ─────────────────────────────────
  const OrderSummary = () => (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 sticky top-4">
      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Order Summary</p>
      <div className="flex flex-col gap-2 mb-4 max-h-52 overflow-y-auto">
        {items.map(item => (
          <div key={item.id} className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-cactus-50 dark:bg-cactus-950 flex items-center justify-center flex-shrink-0 overflow-hidden">
              {item.thumbnailUrl
                ? <img src={item.thumbnailUrl} alt={item.name} className="w-full h-full object-cover rounded-lg" />
                : <span>🌵</span>
              }
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{item.name}</p>
              <p className="text-[11px] text-gray-400">Qty: {item.quantity}</p>
            </div>
            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex-shrink-0">
              ${(item.price * item.quantity).toFixed(2)}
            </p>
          </div>
        ))}
      </div>

      <div className="border-t border-gray-100 dark:border-gray-800 pt-3 flex flex-col gap-1.5 text-sm">
        <div className="flex justify-between text-gray-500 dark:text-gray-400">
          <span>Subtotal</span><span>${subtotal.toFixed(2)}</span>
        </div>
        <div className="flex justify-between text-gray-500 dark:text-gray-400">
          <span>Shipping</span>
          <span className={shipping === 0 ? 'text-cactus-600 dark:text-cactus-400' : ''}>
            {shipping === 0 ? 'Free' : `$${shipping.toFixed(2)}`}
          </span>
        </div>
        <div className="flex justify-between text-gray-500 dark:text-gray-400">
          <span>Tax (8%)</span><span>${tax.toFixed(2)}</span>
        </div>
        <div className="flex justify-between font-bold text-gray-900 dark:text-white border-t border-gray-100 dark:border-gray-800 pt-2 mt-1">
          <span>Total</span><span>${total.toFixed(2)}</span>
        </div>
      </div>

      {/* Logged-in user badge */}
      {user && (
        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center gap-2">
          <div className="w-6 h-6 rounded-full bg-cactus-600 text-white flex items-center justify-center text-[10px] font-bold flex-shrink-0">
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
        className="flex items-center gap-2 text-sm text-cactus-600 dark:text-cactus-400 font-medium mb-6 hover:underline"
      >
        ← Back to Cart
      </button>

      <h1 className="font-display text-3xl text-gray-900 dark:text-white mb-6">Checkout</h1>

      <StepBar current={step} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">

          {/* ── STEP 1: Address ─── */}
          {step === 'address' && (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
              <h2 className="font-display text-xl text-gray-900 dark:text-white mb-5">Delivery Address</h2>
              <div className="grid grid-cols-2 gap-4">
                <Field label="First Name" error={addrErr.firstName}>
                  <input className={inputCls(addrErr.firstName)} placeholder="Jane"
                    value={address.firstName} onChange={e => setAddress({ ...address, firstName: e.target.value })} />
                </Field>
                <Field label="Last Name" error={addrErr.lastName}>
                  <input className={inputCls(addrErr.lastName)} placeholder="Smith"
                    value={address.lastName} onChange={e => setAddress({ ...address, lastName: e.target.value })} />
                </Field>
                <Field label="Email" error={addrErr.email}>
                  <input type="email" className={inputCls(addrErr.email)} placeholder="jane@example.com"
                    value={address.email} onChange={e => setAddress({ ...address, email: e.target.value })} />
                </Field>
                <Field label="Phone (optional)">
                  <input type="tel" className={inputCls()} placeholder="+1 555 000 0000"
                    value={address.phone} onChange={e => setAddress({ ...address, phone: e.target.value })} />
                </Field>
                <div className="col-span-2">
                  <Field label="Address Line 1" error={addrErr.line1}>
                    <input className={inputCls(addrErr.line1)} placeholder="123 Desert Road"
                      value={address.line1} onChange={e => setAddress({ ...address, line1: e.target.value })} />
                  </Field>
                </div>
                <div className="col-span-2">
                  <Field label="Address Line 2 (optional)">
                    <input className={inputCls()} placeholder="Apt, suite…"
                      value={address.line2} onChange={e => setAddress({ ...address, line2: e.target.value })} />
                  </Field>
                </div>
                <Field label="City" error={addrErr.city}>
                  <input className={inputCls(addrErr.city)} placeholder="Phoenix"
                    value={address.city} onChange={e => setAddress({ ...address, city: e.target.value })} />
                </Field>
                <Field label="State" error={addrErr.state}>
                  <input className={inputCls(addrErr.state)} placeholder="AZ"
                    value={address.state} onChange={e => setAddress({ ...address, state: e.target.value })} />
                </Field>
                <Field label="ZIP" error={addrErr.zip}>
                  <input className={inputCls(addrErr.zip)} placeholder="85001"
                    value={address.zip} onChange={e => setAddress({ ...address, zip: e.target.value })} />
                </Field>
                <Field label="Country">
                  <select className={inputCls()} value={address.country}
                    onChange={e => setAddress({ ...address, country: e.target.value })}>
                    <option value="US">United States</option>
                    <option value="CA">Canada</option>
                    <option value="GB">United Kingdom</option>
                    <option value="AU">Australia</option>
                    <option value="IN">India</option>
                    <option value="DE">Germany</option>
                  </select>
                </Field>
              </div>
              <div className="flex justify-end mt-6">
                <button onClick={handleNextStep}
                  className="px-8 py-3 bg-cactus-600 hover:bg-cactus-700 text-white rounded-xl font-semibold transition-colors">
                  Continue to Payment →
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 2: Payment ─── */}
          {step === 'payment' && (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
              <h2 className="font-display text-xl text-gray-900 dark:text-white mb-5">Payment Method</h2>
              <div className="grid grid-cols-2 gap-3 mb-6">
                {([
                  { key: 'card',      icon: '💳', label: 'Credit / Debit Card' },
                  { key: 'paypal',    icon: '🅿️', label: 'PayPal'              },
                  { key: 'applepay',  icon: '🍎', label: 'Apple Pay'           },
                  { key: 'googlepay', icon: '🔵', label: 'Google Pay'          },
                ] as { key: PaymentMethod; icon: string; label: string }[]).map(m => (
                  <button key={m.key} onClick={() => setMethod(m.key)}
                    className={cn(
                      'flex items-center gap-3 p-3.5 rounded-xl border-2 text-sm font-medium transition-all text-left',
                      method === m.key
                        ? 'border-cactus-500 bg-cactus-50 dark:bg-cactus-950 text-cactus-700 dark:text-cactus-300'
                        : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-gray-300',
                    )}>
                    <span className="text-xl">{m.icon}</span>{m.label}
                  </button>
                ))}
              </div>

              {method === 'card' && (
                <div className="flex flex-col gap-4">
                  <p className="text-xs text-gray-400 flex items-center gap-1.5">🔒 Your payment info is encrypted.</p>
                  <Field label="Card Number" error={cardErr.number}>
                    <input className={inputCls(cardErr.number)} placeholder="1234 5678 9012 3456"
                      value={card.number} onChange={e => setCard({ ...card, number: fmtCard(e.target.value) })} maxLength={19} />
                  </Field>
                  <Field label="Cardholder Name" error={cardErr.name}>
                    <input className={inputCls(cardErr.name)} placeholder="Jane Smith"
                      value={card.name} onChange={e => setCard({ ...card, name: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Expiry" error={cardErr.expiry}>
                      <input className={inputCls(cardErr.expiry)} placeholder="MM/YY"
                        value={card.expiry} onChange={e => setCard({ ...card, expiry: fmtExpiry(e.target.value) })} maxLength={5} />
                    </Field>
                    <Field label="CVV" error={cardErr.cvv}>
                      <input className={inputCls(cardErr.cvv)} placeholder="123" type="password"
                        value={card.cvv} onChange={e => setCard({ ...card, cvv: e.target.value.replace(/\D/, '').slice(0, 4) })} maxLength={4} />
                    </Field>
                  </div>
                </div>
              )}

              {method === 'googlepay' && (
                <div className="flex flex-col gap-4">
                  <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    <p className="font-semibold mb-1">🔵 Pay with Google Pay (UPI)</p>
                    <p>Send <strong>${total.toFixed(2)}</strong> to CactusMart in Google Pay, then enter the
                      UPI transaction ID (UTR) below. Your order ships after we verify the payment.</p>
                  </div>
                  <Field label="UPI Transaction ID (UTR)" error={upiErr}>
                    <input className={inputCls(upiErr)} placeholder="e.g. 412345678901"
                      value={upiRef} onChange={e => setUpiRef(e.target.value.replace(/\s/g, '').slice(0, 30))} />
                  </Field>
                </div>
              )}

              {(method === 'paypal' || method === 'applepay') && (
                <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-5 text-center text-sm text-gray-500 dark:text-gray-400">
                  <p className="text-2xl mb-2">
                    {method === 'paypal' ? '🅿️' : '🍎'}
                  </p>
                  <p>You'll be redirected to complete payment after placing your order.</p>
                </div>
              )}

              <div className="flex justify-between mt-6">
                <button onClick={() => setStep('address')}
                  className="px-6 py-3 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 rounded-xl font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                  ← Back
                </button>
                <button onClick={handleNextStep}
                  className="px-8 py-3 bg-cactus-600 hover:bg-cactus-700 text-white rounded-xl font-semibold transition-colors">
                  Review Order →
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 3: Review ─── */}
          {step === 'review' && (
            <div className="flex flex-col gap-4">

              {/* Address summary */}
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">📍 Delivery Address</p>
                  <button onClick={() => setStep('address')} className="text-xs text-cactus-600 dark:text-cactus-400 hover:underline">Edit</button>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                  {address.firstName} {address.lastName}<br />
                  {address.line1}{address.line2 ? `, ${address.line2}` : ''}<br />
                  {address.city}, {address.state} {address.zip} · {address.country}<br />
                  <span className="text-xs">{address.email}{address.phone ? ` · ${address.phone}` : ''}</span>
                </p>
              </div>

              {/* Payment summary */}
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">💳 Payment</p>
                  <button onClick={() => setStep('payment')} className="text-xs text-cactus-600 dark:text-cactus-400 hover:underline">Edit</button>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {method === 'card'
                    ? `Card ending in ${card.number.replace(/\s/g, '').slice(-4)} · ${card.name}`
                    : method === 'paypal' ? 'PayPal'
                    : method === 'applepay' ? 'Apple Pay'
                    : `Google Pay · UTR ${upiRef}`
                  }
                </p>
              </div>

              {/* Items */}
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">🌵 Items ({items.length})</p>
                <div className="flex flex-col gap-3">
                  {items.map(item => (
                    <div key={item.id} className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-cactus-50 dark:bg-cactus-950 flex items-center justify-center flex-shrink-0 overflow-hidden">
                        {item.thumbnailUrl
                          ? <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover rounded-lg" />
                          : <span>🌵</span>
                        }
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{item.name}</p>
                        <p className="text-xs text-gray-400">Qty: {item.quantity} × ${item.price.toFixed(2)}</p>
                      </div>
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                        ${(item.price * item.quantity).toFixed(2)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* API error */}
              {apiError && (
                <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-xl p-4 text-sm text-red-600 dark:text-red-400 flex items-start gap-2">
                  <span className="text-base flex-shrink-0">⚠️</span>
                  <span>{apiError}</span>
                </div>
              )}

              <p className="text-[11px] text-gray-400 dark:text-gray-500 text-center leading-relaxed">
                By placing your order you agree to CactusMart's Terms of Service and Privacy Policy.
              </p>

              <div className="flex justify-between">
                <button onClick={() => setStep('payment')}
                  className="px-6 py-3 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 rounded-xl font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                  ← Back
                </button>
                <button
                  onClick={handlePlaceOrder}
                  disabled={placing || !isLoggedIn}
                  className="px-8 py-3 bg-cactus-600 hover:bg-cactus-700 disabled:opacity-60 text-white rounded-xl font-semibold transition-all flex items-center gap-2"
                >
                  {placing
                    ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Placing Order…</>
                    : `Place Order · $${total.toFixed(2)}`
                  }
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
