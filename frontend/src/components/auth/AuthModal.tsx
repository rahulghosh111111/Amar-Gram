'use client';

// src/components/auth/AuthModal.tsx
// Log in / Register box.
//  • "Continue with Google" (shown when Google sign-in is set up on the server)
//  • Register with a Gmail address + strong password → 6-digit code by email
import { useState, useEffect } from 'react';
import { useAuth }  from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useStoreConfig } from '../../hooks/useStoreConfig';
import { cn }       from '../../utils/cn';
import { BrandMark } from '../brand/BrandMark';

type Tab = 'login' | 'register';

interface AuthModalProps {
  isOpen: boolean; onClose: () => void;
  reason?: string; defaultTab?: Tab;
}

const GMAIL_RE = /^[a-z0-9](?:[a-z0-9.+_-]{0,62}[a-z0-9])?@(gmail|googlemail)\.com$/i;
const PASSWORD_RULES: { label: string; test: (p: string) => boolean }[] = [
  { label: '8+ characters',          test: p => p.length >= 8 },
  { label: 'Upper & lower case',     test: p => /[a-z]/.test(p) && /[A-Z]/.test(p) },
  { label: 'A number',               test: p => /\d/.test(p) },
  { label: 'A symbol (! @ # $ …)',   test: p => /[^A-Za-z0-9]/.test(p) },
];

function Field({ label, type = 'text', value, onChange, error, placeholder, autoComplete, inputMode, maxLength, className }: {
  label: string; type?: string; value: string; placeholder?: string;
  onChange: (v: string) => void; error?: string; autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']; maxLength?: number; className?: string;
}) {
  const [show, setShow] = useState(false);
  const isPwd = type === 'password';
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
      <div className="relative">
        <input type={isPwd && show ? 'text' : type} value={value} onChange={e => onChange(e.target.value)}
          placeholder={placeholder} autoComplete={autoComplete} inputMode={inputMode} maxLength={maxLength}
          className={cn('w-full px-3 py-2.5 text-sm border rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500 transition-colors', error ? 'border-red-400' : 'border-gray-200 dark:border-gray-700', isPwd && 'pr-10', className)} />
        {isPwd && <button type="button" tabIndex={-1} onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs" aria-label={show ? 'Hide password' : 'Show password'}>{show ? '🙈' : '👁'}</button>}
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

function GoogleButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="w-full py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-100 text-sm font-semibold flex items-center justify-center gap-3 transition-colors">
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
      </svg>
      Continue with Google
    </button>
  );
}

const Spinner = () => <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />;
const primaryBtn = 'w-full py-3 bg-forest-600 hover:bg-forest-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 mt-1';

export function AuthModal({ isOpen, onClose, reason, defaultTab = 'login' }: AuthModalProps) {
  const { login, register, verifyCode, resendCode, googleSignIn } = useAuth();
  const { showToast } = useToast();
  const config = useStoreConfig();
  const [tab,      setTab]      = useState<Tab>(defaultTab);
  const [loading,  setLoading]  = useState(false);
  const [apiError, setApiError] = useState('');
  const [loginEmail,    setLoginEmail]    = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginErrors,   setLoginErrors]   = useState<{email?:string;password?:string}>({});
  const [regUsername, setRegUsername] = useState('');
  const [regEmail,    setRegEmail]    = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm,  setRegConfirm]  = useState('');
  const [regErrors,   setRegErrors]   = useState<{username?:string;email?:string;password?:string;confirm?:string}>({});
  // Code step: the Gmail the code was sent to, the typed code and the resend countdown
  const [codeFor,  setCodeFor]  = useState<string | null>(null);
  const [code,     setCode]     = useState('');
  const [waitSecs, setWaitSecs] = useState(0);

  useEffect(() => { if (isOpen) { setTab(defaultTab); setApiError(''); setCodeFor(null); setCode(''); } }, [isOpen, defaultTab]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  useEffect(() => {
    if (waitSecs <= 0) return;
    const t = setTimeout(() => setWaitSecs(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [waitSecs]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof loginErrors = {};
    if (!loginEmail.trim()) errs.email = 'Email is required';
    if (!loginPassword)     errs.password = 'Password is required';
    setLoginErrors(errs);
    if (Object.keys(errs).length) return;
    setLoading(true); setApiError('');
    try { await login(loginEmail.trim(), loginPassword); showToast('Welcome back! 🌸'); onClose(); }
    catch (err) { setApiError(err instanceof Error ? err.message : 'Login failed'); }
    finally { setLoading(false); }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof regErrors = {};
    if (!/^[A-Za-z0-9_.-]{3,30}$/.test(regUsername.trim())) errs.username = '3–30 letters, numbers, . _ or -';
    if (!GMAIL_RE.test(regEmail.trim()))                    errs.email    = 'Use your Gmail address (…@gmail.com)';
    if (!PASSWORD_RULES.every(r => r.test(regPassword)))    errs.password = 'Password does not meet all the rules below';
    if (regPassword !== regConfirm)                         errs.confirm  = 'Passwords do not match';
    setRegErrors(errs);
    if (Object.keys(errs).length) return;
    setLoading(true); setApiError('');
    try {
      const sent = await register(regUsername.trim(), regEmail.trim().toLowerCase(), regPassword);
      setCodeFor(sent.email); setCode(''); setWaitSecs(sent.resendInSeconds);
    }
    catch (err) { setApiError(err instanceof Error ? err.message : 'Registration failed'); }
    finally { setLoading(false); }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeFor) return;
    if (!/^\d{6}$/.test(code)) { setApiError('Enter the 6-digit code from the email'); return; }
    setLoading(true); setApiError('');
    try { await verifyCode(codeFor, code); showToast('Account created! Welcome to Pushpayan 🌸'); onClose(); }
    catch (err) { setApiError(err instanceof Error ? err.message : 'Could not check the code'); }
    finally { setLoading(false); }
  };

  const handleResend = async () => {
    if (!codeFor || waitSecs > 0) return;
    setApiError('');
    try { const sent = await resendCode(codeFor); setWaitSecs(sent.resendInSeconds); showToast('A new code is on its way 📧', 'info'); }
    catch (err) { setApiError(err instanceof Error ? err.message : 'Could not send a new code'); }
  };

  const google = config.googleSignIn && !codeFor && (
    <div className="px-6 pt-5 flex flex-col gap-4">
      <GoogleButton onClick={googleSignIn} />
      <div className="flex items-center gap-3 text-[11px] uppercase tracking-widest text-gray-400">
        <span className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />or<span className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 w-full max-w-md overflow-hidden max-h-[calc(100vh-2rem)] overflow-y-auto">
        <div className="relative px-6 pt-6 pb-4 text-center border-b border-gray-100 dark:border-gray-800">
          <BrandMark size={56} className="mx-auto mb-2" />
          <h2 className="text-xl font-bold tracking-[0.14em] text-forest-600 dark:text-white">PUSHPAYAN</h2>
          <p className="text-[10px] font-semibold tracking-[0.45em] text-forest-500 dark:text-forest-300 -mt-0.5">NURSERY</p>
          {reason && !codeFor && <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 rounded-lg px-3 py-2 mt-3 border border-amber-100 dark:border-amber-900">{reason}</p>}
          <button onClick={onClose} className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors" aria-label="Close">✕</button>
        </div>

        {!codeFor && (
          <div className="flex border-b border-gray-100 dark:border-gray-800">
            {(['login','register'] as Tab[]).map(t => (
              <button key={t} onClick={() => { setTab(t); setApiError(''); }}
                className={cn('flex-1 py-3 text-sm font-semibold capitalize transition-colors', tab===t ? 'text-forest-600 dark:text-forest-400 border-b-2 border-forest-600 dark:border-forest-400' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300')}>
                {t === 'login' ? 'Log In' : 'Register'}
              </button>
            ))}
          </div>
        )}

        {google}
        {apiError && <div className="mx-6 mt-4 px-4 py-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-600 dark:text-red-400 flex items-center gap-2">⚠️ {apiError}</div>}

        {/* ── Code step ── */}
        {codeFor && (
          <form onSubmit={handleVerify} className="px-6 py-5 flex flex-col gap-4">
            <div className="text-center">
              <p className="text-3xl mb-2">📧</p>
              <h3 className="font-semibold text-gray-900 dark:text-white">Check your Gmail</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">We sent a 6-digit code to <strong className="text-gray-700 dark:text-gray-200 break-all">{codeFor}</strong>. It expires in 10 minutes.</p>
            </div>
            <Field label="Confirmation code" value={code} onChange={v => setCode(v.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
              className="text-center text-2xl font-bold tracking-[0.5em]" />
            <button type="submit" disabled={loading || code.length !== 6} className={primaryBtn}>
              {loading ? <><Spinner />Checking…</> : 'Confirm & create account'}
            </button>
            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={() => { setCodeFor(null); setApiError(''); }} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">← Change details</button>
              <button type="button" onClick={handleResend} disabled={waitSecs > 0}
                className="text-forest-600 dark:text-forest-400 font-medium hover:underline disabled:text-gray-400 disabled:no-underline">
                {waitSecs > 0 ? `Send a new code in ${waitSecs}s` : 'Send a new code'}
              </button>
            </div>
            <p className="text-[11px] text-gray-400 text-center">Can&apos;t find it? Check the Spam and Promotions folders.</p>
          </form>
        )}

        {!codeFor && tab === 'login' && (
          <form onSubmit={handleLogin} className="px-6 py-5 flex flex-col gap-4">
            <Field label="Gmail address" type="email" value={loginEmail} onChange={setLoginEmail} error={loginErrors.email} placeholder="you@gmail.com" autoComplete="email" />
            <Field label="Password" type="password" value={loginPassword} onChange={setLoginPassword} error={loginErrors.password} placeholder="••••••••" autoComplete="current-password" />
            <button type="submit" disabled={loading} className={primaryBtn}>
              {loading ? <><Spinner />Logging in…</> : 'Log In'}
            </button>
            <p className="text-center text-xs text-gray-400">No account? <button type="button" onClick={() => setTab('register')} className="text-forest-600 dark:text-forest-400 font-medium hover:underline">Register here</button></p>
          </form>
        )}

        {!codeFor && tab === 'register' && (
          <form onSubmit={handleRegister} className="px-6 py-5 flex flex-col gap-4">
            <Field label="Username" value={regUsername} onChange={setRegUsername} error={regErrors.username} placeholder="plant_lover" autoComplete="username" />
            <Field label="Gmail address" type="email" value={regEmail} onChange={setRegEmail} error={regErrors.email} placeholder="you@gmail.com" autoComplete="email" />
            <div className="flex flex-col gap-2">
              <Field label="Password" type="password" value={regPassword} onChange={setRegPassword} error={regErrors.password} placeholder="Create a strong password" autoComplete="new-password" />
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
                {PASSWORD_RULES.map(r => {
                  const okRule = r.test(regPassword);
                  return (
                    <li key={r.label} className={cn('text-[11px] flex items-center gap-1.5', okRule ? 'text-forest-600 dark:text-forest-400' : 'text-gray-400')}>
                      <span aria-hidden>{okRule ? '✓' : '○'}</span>{r.label}
                    </li>
                  );
                })}
              </ul>
            </div>
            <Field label="Confirm Password" type="password" value={regConfirm} onChange={setRegConfirm} error={regErrors.confirm} placeholder="Repeat password" autoComplete="new-password" />
            <button type="submit" disabled={loading} className={primaryBtn}>
              {loading ? <><Spinner />Sending code…</> : 'Send confirmation code'}
            </button>
            <p className="text-center text-xs text-gray-400">Already registered? <button type="button" onClick={() => setTab('login')} className="text-forest-600 dark:text-forest-400 font-medium hover:underline">Log in</button></p>
          </form>
        )}
        {!codeFor && <p className="text-center text-[11px] text-gray-300 dark:text-gray-600 px-6 pb-5">You can browse freely without logging in. Login is required to bid or purchase.</p>}
      </div>
    </div>
  );
}
