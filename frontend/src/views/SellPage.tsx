'use client';

// src/views/SellPage.tsx
// "Sell on Amar Gram": how selling works, what a shop owner needs, the seller
// terms, and the application form. After applying it shows the application's
// status; once approved it links to the Seller Dashboard.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../context/AuthContext';
import { useAuthModal } from '../context/AuthModalContext';
import { useToast } from '../context/ToastContext';
import { jsonFetch } from '../utils/http';
import { cn } from '../utils/cn';
import { BUSINESS_TYPES, SELLER_STATUS, SELLER_TERMS, pct, type Seller, type BusinessType } from '../utils/seller';

const STEPS = [
  { icon: '📝', title: 'Apply',          text: 'Tell us about your shop and add your PAN, bank and (for food) FSSAI details.' },
  { icon: '✅', title: 'Get approved',    text: 'Our team checks your details, usually within 2 working days.' },
  { icon: '🧺', title: 'List products',   text: 'Add products with photos, price, pack size and dates. We review each one.' },
  { icon: '📦', title: 'Pack orders',     text: 'You see the orders for your products, pack them and we deliver.' },
  { icon: '💸', title: 'Get paid',        text: 'After delivery we send the sale amount minus commission to your bank.' },
];

const NEEDED = [
  ['PAN', 'of the owner or the business'],
  ['Bank account', 'in the same name, with IFSC (for payouts)'],
  ['FSSAI number', '14 digits, needed to sell any food item'],
  ['GSTIN', 'if your business is registered for GST (optional otherwise)'],
  ['Shop address', 'where we pick up your orders'],
  ['Mobile & email', 'to reach you about orders'],
];

const EMPTY = {
  shopName: '', shopDescription: '', businessType: 'proprietorship' as BusinessType, categoriesNote: '', sellsFood: true,
  ownerName: '', phone: '', email: '', addressLine1: '', addressLine2: '', city: '', state: 'West Bengal', pincode: '',
  pan: '', gstin: '', fssaiNumber: '', bankAccountName: '', bankAccountNumber: '', bankIfsc: '', upiId: '',
};
type Form = typeof EMPTY;

const input = 'w-full px-3 py-2.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-cream dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500';

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={cn('flex flex-col gap-1.5', wide && 'sm:col-span-2')}>
      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-gray-400">{hint}</span>}
    </label>
  );
}

export function SellPage() {
  const { user, isLoggedIn, refreshUser } = useAuth();
  const { openModal } = useAuthModal();
  const { showToast } = useToast();
  const [seller, setSeller]   = useState<Seller | null>(null);
  const [rate, setRate]       = useState(0.1);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm]       = useState<Form>(EMPTY);
  const [agree, setAgree]     = useState(false);
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState('');

  useEffect(() => {
    if (!isLoggedIn) { setLoading(false); return; }
    jsonFetch<{ seller: Seller | null; defaultCommissionRate: number }>('/api/seller/me')
      .then(r => {
        setSeller(r.seller); setRate(r.defaultCommissionRate);
        if (r.seller) {
          const s = r.seller;
          // Masked PAN / bank numbers must be typed again when re-applying
          setForm({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map(k => [k, (s as any)[k] ?? (EMPTY as any)[k]])),
            pan: '', bankAccountNumber: '' } as Form);
        } else if (user) setForm(f => ({ ...f, email: user.email, ownerName: f.ownerName }));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isLoggedIn, user]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) { openModal('Log in or create an account to apply as a seller.', 'login'); return; }
    setSaving(true); setError('');
    try {
      const r = await jsonFetch<{ seller: Seller }>('/api/seller/apply', { method: 'POST', json: { ...form, acceptTerms: agree } });
      setSeller(r.seller); setEditing(false);
      showToast('Application sent! We will email you when it is reviewed. 🏪');
      refreshUser?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the application');
    } finally { setSaving(false); }
  };

  const showForm = !seller || editing;

  return (
    <div className="max-w-5xl mx-auto">
      {/* ── Intro ── */}
      <section className="rounded-3xl bg-cream dark:bg-gray-900 border border-forest-100 dark:border-gray-800 shadow-sm p-6 sm:p-10 mb-6">
        <span className="inline-flex text-xs font-semibold text-forest-700 dark:text-forest-200 bg-forest-50 dark:bg-forest-900/60 border border-forest-100 dark:border-forest-800 px-3 py-1.5 rounded-full">
          🏪 Sell on Amar Gram · <span lang="bn" className="ml-1">আমার গ্রামে বিক্রি করুন</span>
        </span>
        <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
          Grow your shop with <span className="text-forest-600 dark:text-forest-300">Amar Gram</span>
        </h1>
        <p className="mt-3 text-gray-500 dark:text-gray-400 max-w-2xl leading-relaxed">
          Local grocers, dairies, farmers and home businesses can list their products on Amar Gram. We bring the customers,
          take the payment and deliver; you pack the order and get paid to your bank. Our commission is
          <strong className="text-gray-800 dark:text-gray-200"> {pct(rate)} of each sale</strong>, with no joining or listing fee.
        </p>
        <ol className="mt-8 grid grid-cols-1 sm:grid-cols-5 gap-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl bg-sage dark:bg-gray-800/60 p-4">
              <p className="text-2xl">{s.icon}</p>
              <p className="mt-2 text-sm font-bold text-gray-900 dark:text-white">{i + 1}. {s.title}</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 leading-relaxed">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── Status of my application ── */}
      {!loading && seller && !editing && (
        <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-cream dark:bg-gray-900 p-6 mb-6">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">{seller.shopName}</h2>
            <span className={cn('text-xs font-bold px-2.5 py-1 rounded-full', SELLER_STATUS[seller.status].cls)}>{SELLER_STATUS[seller.status].label}</span>
          </div>
          {seller.status === 'pending' && <p className="mt-2 text-sm text-gray-500">Thanks! We are checking your details and will email {seller.email} when it is done.</p>}
          {seller.status === 'approved' && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-sm text-gray-500">Your shop is approved. Commission: {pct(seller.commissionRate)}.</p>
              <Link href="/seller" className="px-5 py-2.5 rounded-xl bg-forest-600 hover:bg-forest-700 text-white text-sm font-semibold">Open Seller Dashboard →</Link>
            </div>
          )}
          {(seller.status === 'rejected' || seller.status === 'suspended') && (
            <p className="mt-2 text-sm text-red-600 dark:text-red-400">Reason: {seller.statusNote ?? 'not given'}</p>
          )}
          {(seller.status === 'pending' || seller.status === 'rejected') && (
            <button onClick={() => { setEditing(true); setAgree(false); }} className="mt-4 text-sm font-semibold text-forest-700 dark:text-forest-300 underline">
              {seller.status === 'rejected' ? 'Correct and send again' : 'Edit my application'}
            </button>
          )}
        </section>
      )}

      {showForm && !loading && (
        <div className="grid lg:grid-cols-3 gap-6">
          {/* ── What you need ── */}
          <aside className="lg:order-2 flex flex-col gap-4">
            <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-cream dark:bg-gray-900 p-5">
              <h3 className="font-bold text-gray-900 dark:text-white mb-3">Keep these ready</h3>
              <ul className="flex flex-col gap-2.5 text-sm">
                {NEEDED.map(([t, d]) => (
                  <li key={t}><span className="font-semibold text-gray-800 dark:text-gray-200">{t}</span> <span className="text-gray-500 dark:text-gray-400">· {d}</span></li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-forest-100 dark:border-gray-700 bg-forest-50 dark:bg-gray-900 p-5 text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
              🔒 Your PAN and bank details are used only to verify you and pay you. Customers see your shop name and city only.
            </div>
          </aside>

          {/* ── Application form ── */}
          <form onSubmit={submit} className="lg:col-span-2 lg:order-1 rounded-2xl border border-gray-200 dark:border-gray-700 bg-cream dark:bg-gray-900 p-6 flex flex-col gap-6">
            {!isLoggedIn && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-100 dark:border-amber-900 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
                🔒 <button type="button" onClick={() => openModal('Log in or create an account to apply as a seller.', 'login')} className="underline font-semibold">Log in or create an account</button> first. Your seller account is linked to it.
              </div>
            )}

            <fieldset className="grid sm:grid-cols-2 gap-4">
              <legend className="text-lg font-bold text-gray-900 dark:text-white mb-3">1. Your shop</legend>
              <Field label="Shop name *"><input className={input} value={form.shopName} onChange={set('shopName')} placeholder="Ghosh Dairy" /></Field>
              <Field label="Business type *">
                <select className={input} value={form.businessType} onChange={set('businessType')}>
                  {BUSINESS_TYPES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                </select>
              </Field>
              <Field label="What will you sell?" wide hint="e.g. Fresh milk, paneer and ghee; seasonal vegetables from our farm">
                <input className={input} value={form.categoriesNote} onChange={set('categoriesNote')} />
              </Field>
              <Field label="About your shop" wide><textarea rows={2} className={cn(input, 'resize-none')} value={form.shopDescription} onChange={set('shopDescription')} /></Field>
              <label className="sm:col-span-2 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" checked={form.sellsFood} onChange={set('sellsFood')} className="w-4 h-4 accent-forest-600" />
                I will sell food items (FSSAI number required)
              </label>
            </fieldset>

            <fieldset className="grid sm:grid-cols-2 gap-4">
              <legend className="text-lg font-bold text-gray-900 dark:text-white mb-3">2. Contact &amp; pickup address</legend>
              <Field label="Owner's full name *"><input className={input} value={form.ownerName} onChange={set('ownerName')} /></Field>
              <Field label="Mobile *"><input className={input} value={form.phone} onChange={set('phone')} placeholder="98300 12345" inputMode="tel" /></Field>
              <Field label="Email *" wide><input type="email" className={input} value={form.email} onChange={set('email')} /></Field>
              <Field label="Address *" wide><input className={input} value={form.addressLine1} onChange={set('addressLine1')} placeholder="Shop no., street" /></Field>
              <Field label="Area / landmark" wide><input className={input} value={form.addressLine2} onChange={set('addressLine2')} /></Field>
              <Field label="City / town *"><input className={input} value={form.city} onChange={set('city')} /></Field>
              <Field label="State *"><input className={input} value={form.state} onChange={set('state')} /></Field>
              <Field label="PIN code *"><input className={input} value={form.pincode} onChange={set('pincode')} inputMode="numeric" maxLength={6} /></Field>
            </fieldset>

            <fieldset className="grid sm:grid-cols-2 gap-4">
              <legend className="text-lg font-bold text-gray-900 dark:text-white mb-3">3. Tax &amp; licences</legend>
              <Field label="PAN *" hint="10 characters, e.g. ABCDE1234F"><input className={cn(input, 'uppercase')} value={form.pan} onChange={set('pan')} maxLength={10} /></Field>
              <Field label="GSTIN" hint="Optional if you are not registered for GST"><input className={cn(input, 'uppercase')} value={form.gstin} onChange={set('gstin')} maxLength={15} /></Field>
              <Field label={`FSSAI licence / registration no.${form.sellsFood ? ' *' : ''}`} hint="14 digits, from foscos.fssai.gov.in" wide>
                <input className={input} value={form.fssaiNumber} onChange={set('fssaiNumber')} inputMode="numeric" maxLength={14} />
              </Field>
            </fieldset>

            <fieldset className="grid sm:grid-cols-2 gap-4">
              <legend className="text-lg font-bold text-gray-900 dark:text-white mb-3">4. Bank account for payouts</legend>
              <Field label="Account holder name *"><input className={input} value={form.bankAccountName} onChange={set('bankAccountName')} /></Field>
              <Field label="Account number *"><input className={input} value={form.bankAccountNumber} onChange={set('bankAccountNumber')} inputMode="numeric" autoComplete="off" /></Field>
              <Field label="IFSC *" hint="e.g. SBIN0001234"><input className={cn(input, 'uppercase')} value={form.bankIfsc} onChange={set('bankIfsc')} maxLength={11} /></Field>
              <Field label="UPI ID" hint="Optional"><input className={input} value={form.upiId} onChange={set('upiId')} placeholder="name@okaxis" /></Field>
            </fieldset>

            <fieldset>
              <legend className="text-lg font-bold text-gray-900 dark:text-white mb-3">5. Seller terms</legend>
              <ul className="list-disc pl-5 flex flex-col gap-1.5 text-sm text-gray-600 dark:text-gray-400 max-h-56 overflow-y-auto rounded-xl bg-gray-50 dark:bg-gray-800/60 p-4">
                {SELLER_TERMS.map(t => <li key={t}>{t}</li>)}
                <li>Commission: {pct(rate)} of the selling price of each item sold, deducted before payout.</li>
              </ul>
              <label className="mt-3 flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-0.5 w-4 h-4 accent-forest-600" />
                I have read and accept the seller terms, and the details above are true.
              </label>
            </fieldset>

            {error && <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 rounded-lg px-3 py-2">{error}</p>}
            <div className="flex gap-3">
              <button type="submit" disabled={saving || !agree}
                className="px-6 py-3 rounded-xl bg-forest-600 hover:bg-forest-700 disabled:opacity-50 text-white font-semibold">
                {saving ? 'Sending…' : seller ? 'Send application again' : 'Send application'}
              </button>
              {editing && <button type="button" onClick={() => setEditing(false)} className="px-4 py-3 text-sm text-gray-500">Cancel</button>}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
