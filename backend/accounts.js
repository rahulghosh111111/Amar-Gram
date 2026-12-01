// accounts.js — signing up and signing in.
//
//  • Gmail + password sign-up, confirmed with a 6-digit code sent by email
//    (POST /api/auth/register → POST /api/auth/register/verify).
//  • "Continue with Google" (OAuth 2.0 authorization-code flow, done on the
//    server so the client secret never leaves it). The website gets the login
//    cookie directly; the mobile app gets a one-time code that it swaps for a
//    token, protected with PKCE so another app can't steal it.
//
// Settings (backend/.env): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and
// optionally GOOGLE_REDIRECT_URI (defaults to <FRONTEND_URL>/api/auth/google/callback).

import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt    from 'jsonwebtoken';
import { notificationStatus, sendOtpEmail } from './notify.js';

const env = key => (process.env[key] ?? '').trim();

export const GMAIL_RE = /^[a-z0-9](?:[a-z0-9.+_-]{0,62}[a-z0-9])?@(gmail|googlemail)\.com$/i;
const USERNAME_RE     = /^[A-Za-z0-9_.-]{3,30}$/;
const OTP_TTL_MIN     = 10;
const OTP_RESEND_SEC  = 60;
const OTP_MAX_TRIES   = 5;

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters';
  if (pw.length > 128) return 'Password is too long';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) return 'Password needs both upper-case and lower-case letters';
  if (!/\d/.test(pw)) return 'Password needs at least one number';
  if (!/[^A-Za-z0-9]/.test(pw)) return 'Password needs at least one symbol, e.g. ! @ # $';
  return null;
}

// Tiny in-memory rate limiter (one server instance is enough for this shop)
const hits = new Map();
function tooMany(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter(t => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k);
  return list.length > max;
}

const b64url = buf => Buffer.from(buf).toString('base64url');
const sha256b64url = s => crypto.createHash('sha256').update(s).digest('base64url');

/**
 * The user object every sign-in route returns. isDelivery is true when the
 * account's confirmed email belongs to someone on the delivery staff list.
 */
export async function userPayload(pool, row) {
  let isDelivery = false;
  const { rows: [seller] } = await pool.query('SELECT status FROM sellers WHERE user_id=$1', [row.id]).catch(() => ({ rows: [] }));
  if (row.email_verified && row.email) {
    const { rows } = await pool.query('SELECT 1 FROM delivery_people WHERE LOWER(email)=LOWER($1)', [row.email]);
    isDelivery = rows.length > 0;
  }
  return {
    id: row.id, username: row.username, email: row.email, role: row.role,
    avatar: row.avatar ?? null, emailVerified: Boolean(row.email_verified), isDelivery,
    sellerStatus: seller?.status ?? null,   // null | 'pending' | 'approved' | 'rejected' | 'suspended'
  };
}

export function registerAccountRoutes(app, { pool, signToken, sendAuthCookie, IS_PROD, JWT_SECRET, webUrl }) {
  const otpHash = (email, code) => crypto.createHmac('sha256', JWT_SECRET).update(`${email.toLowerCase()}|${code}`).digest('hex');
  const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const ip = req => req.ip ?? req.socket?.remoteAddress ?? 'unknown';

  async function deliverCode(email, code, username) {
    if (notificationStatus().email) return sendOtpEmail(email, code, username);
    if (!IS_PROD) {   // local testing without SMTP: print it where the developer can see it
      console.log(`📧 [dev, email not set up] Sign-up code for ${email}: ${code}`);
      return;
    }
    throw Object.assign(new Error('Sign-up emails are not set up yet. Please try again later.'), { status: 503 });
  }

  async function signInResponse(res, row) {
    const token = signToken(row.id);
    sendAuthCookie(res, token);
    return res.json({ user: await userPayload(pool, row), token });
  }

  // ── Sign-up step 1: check details and email a code ─────────────────────────
  app.post('/api/auth/register', async (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const email    = String(req.body?.email ?? '').trim().toLowerCase();
    const password = req.body?.password;

    if (tooMany(`reg:${ip(req)}`, 10, 15 * 60_000))
      return res.status(429).json({ error: 'Too many sign-up attempts. Please wait a few minutes.' });
    if (!USERNAME_RE.test(username))
      return res.status(400).json({ error: 'Username: 3–30 letters, numbers, dots, dashes or underscores' });
    if (!GMAIL_RE.test(email))
      return res.status(400).json({ error: 'Please use a valid Gmail address (…@gmail.com)' });
    const weak = passwordProblem(password);
    if (weak) return res.status(400).json({ error: weak });

    try {
      const taken = await pool.query('SELECT email FROM users WHERE LOWER(email)=$1 OR LOWER(username)=LOWER($2)', [email, username]);
      if (taken.rows.length)
        return res.status(409).json({ error: taken.rows.some(r => r.email.toLowerCase() === email)
          ? 'An account with this Gmail already exists. Log in instead.' : 'That username is taken. Try another one.' });

      const recent = await pool.query(
        `SELECT created_at FROM email_otps WHERE LOWER(email)=$1 AND purpose='register' AND created_at > NOW() - make_interval(secs => $2)`,
        [email, OTP_RESEND_SEC]);
      if (recent.rows.length)
        return res.status(429).json({ error: 'A code was just sent. Please wait a minute before asking again.' });

      const code = newCode();
      const passwordHash = await bcrypt.hash(password, 10);
      await pool.query(`DELETE FROM email_otps WHERE LOWER(email)=$1 AND purpose='register'`, [email]);
      await pool.query(
        `INSERT INTO email_otps (email, purpose, code_hash, payload, expires_at)
         VALUES ($1,'register',$2,$3, NOW() + make_interval(mins => $4))`,
        [email, otpHash(email, code), JSON.stringify({ username, passwordHash }), OTP_TTL_MIN]);
      try {
        await deliverCode(email, code, username);
      } catch (err) {
        await pool.query(`DELETE FROM email_otps WHERE LOWER(email)=$1 AND purpose='register'`, [email]);
        throw err;
      }
      console.log(`📝 Sign-up code sent to ${email}`);
      res.status(202).json({ otpRequired: true, email, expiresInSeconds: OTP_TTL_MIN * 60, resendInSeconds: OTP_RESEND_SEC });
    } catch (err) {
      console.error('Register error:', err.message);
      res.status(err.status ?? 500).json({ error: err.status ? err.message : 'Could not send the code. Please try again.' });
    }
  });

  // ── Sign-up step 2: check the code and create the account ─────────────────
  app.post('/api/auth/register/verify', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const code  = String(req.body?.code ?? '').replace(/\s/g, '');
    if (!email || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code from the email' });
    if (tooMany(`otp:${ip(req)}`, 30, 15 * 60_000)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [otp] } = await client.query(
        `SELECT * FROM email_otps WHERE LOWER(email)=$1 AND purpose='register' ORDER BY id DESC LIMIT 1 FOR UPDATE`, [email]);
      if (!otp || new Date(otp.expires_at) < new Date()) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'This code has expired. Tap “Send a new code”.' });
      }
      if (otp.attempts >= OTP_MAX_TRIES) {
        await client.query('ROLLBACK');
        return res.status(429).json({ error: 'Too many wrong codes. Tap “Send a new code”.' });
      }
      const expected = Buffer.from(otp.code_hash, 'hex');
      const given    = Buffer.from(otpHash(email, code), 'hex');
      if (!crypto.timingSafeEqual(expected, given)) {
        await client.query('UPDATE email_otps SET attempts=attempts+1 WHERE id=$1', [otp.id]);
        await client.query('COMMIT');
        const left = OTP_MAX_TRIES - otp.attempts - 1;
        return res.status(400).json({ error: left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Wrong code. Tap “Send a new code”.' });
      }

      const { username, passwordHash } = otp.payload ?? {};
      const taken = await client.query('SELECT 1 FROM users WHERE LOWER(email)=$1 OR LOWER(username)=LOWER($2)', [email, username]);
      if (taken.rows.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'This Gmail or username was registered meanwhile. Please log in.' });
      }
      const { rows: [user] } = await client.query(
        `INSERT INTO users (id, username, email, password, role, email_verified, created_at)
         VALUES (gen_random_uuid(), $1, $2, $3, 'user', true, NOW())
         RETURNING id, username, email, role, avatar, email_verified`,
        [username, email, passwordHash]);
      await client.query(`DELETE FROM email_otps WHERE LOWER(email)=$1 AND purpose='register'`, [email]);
      await client.query('COMMIT');
      console.log(`✅ Registered (email confirmed): ${user.username} (${user.id})`);
      return signInResponse(res, user);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('Verify error:', err.message);
      res.status(500).json({ error: 'Could not create the account. Please try again.' });
    } finally {
      client.release();
    }
  });

  // ── Sign-up: send a fresh code ─────────────────────────────────────────────
  app.post('/api/auth/register/resend', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!GMAIL_RE.test(email)) return res.status(400).json({ error: 'Invalid Gmail address' });
    if (tooMany(`resend:${ip(req)}`, 10, 15 * 60_000)) return res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
    try {
      const { rows: [otp] } = await pool.query(
        `SELECT * FROM email_otps WHERE LOWER(email)=$1 AND purpose='register' ORDER BY id DESC LIMIT 1`, [email]);
      if (!otp) return res.status(400).json({ error: 'Please fill in the sign-up form again.' });
      const ageSec = (Date.now() - new Date(otp.created_at).getTime()) / 1000;
      if (ageSec < OTP_RESEND_SEC)
        return res.status(429).json({ error: `Please wait ${Math.ceil(OTP_RESEND_SEC - ageSec)} seconds before asking for a new code.` });

      const code = newCode();
      await pool.query(`DELETE FROM email_otps WHERE LOWER(email)=$1 AND purpose='register'`, [email]);
      await pool.query(
        `INSERT INTO email_otps (email, purpose, code_hash, payload, expires_at)
         VALUES ($1,'register',$2,$3, NOW() + make_interval(mins => $4))`,
        [email, otpHash(email, code), JSON.stringify(otp.payload), OTP_TTL_MIN]);
      await deliverCode(email, code, otp.payload?.username ?? 'there');
      res.json({ sent: true, expiresInSeconds: OTP_TTL_MIN * 60, resendInSeconds: OTP_RESEND_SEC });
    } catch (err) {
      console.error('Resend error:', err.message);
      res.status(err.status ?? 500).json({ error: err.status ? err.message : 'Could not send the code. Please try again.' });
    }
  });

  // ════════════════════════════════════════════════════════════
  //  GOOGLE SIGN-IN
  // ════════════════════════════════════════════════════════════
  const GOOGLE_ID     = env('GOOGLE_CLIENT_ID');
  const GOOGLE_SECRET = env('GOOGLE_CLIENT_SECRET');
  const REDIRECT_URI  = env('GOOGLE_REDIRECT_URI') || `${webUrl}/api/auth/google/callback`;
  const googleEnabled = () => Boolean(GOOGLE_ID && GOOGLE_SECRET);
  const handoffs      = new Map();   // one-time code → { userId, challenge, exp }

  const safeReturnTo = p => (typeof p === 'string' && /^\/(?!\/)[\w\-./?=&%#~]*$/.test(p) && p.length < 300 ? p : '/home');
  const safeAppRedirect = u => {
    if (typeof u !== 'string' || u.length > 300) return null;
    if (/^(cactusmart|exp|exps):\/\/[^\s"'<>]*$/i.test(u)) return u;   // the app (built) or Expo Go
    if (!IS_PROD && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[^\s"'<>]*$/.test(u)) return u;   // Expo web preview
    return null;
  };
  const withParam = (url, key, value) => `${url}${url.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;

  app.locals.google = { enabled: googleEnabled, startUrl: () => new URL('/api/auth/google/start', REDIRECT_URI).href };

  app.get('/api/auth/google/start', (req, res) => {
    if (!googleEnabled()) return res.status(503).type('text').send('Google sign-in is not set up on this server yet.');
    const platform = req.query.platform === 'app' ? 'app' : 'web';
    const appRedirect = platform === 'app' ? safeAppRedirect(req.query.redirect) : null;
    const challenge   = platform === 'app' ? String(req.query.challenge ?? '') : '';
    if (platform === 'app' && (!appRedirect || !/^[A-Za-z0-9_-]{43}$/.test(challenge)))
      return res.status(400).type('text').send('Invalid app sign-in request.');

    const nonce = b64url(crypto.randomBytes(16));
    const state = jwt.sign({ n: nonce, p: platform, r: safeReturnTo(req.query.returnTo), a: appRedirect, c: challenge }, JWT_SECRET, { expiresIn: '10m' });
    res.cookie('g_nonce', nonce, { httpOnly: true, sameSite: 'lax', secure: IS_PROD, maxAge: 10 * 60_000, path: '/api/auth/google' });

    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: GOOGLE_ID, redirect_uri: REDIRECT_URI, response_type: 'code',
      scope: 'openid email profile', state, prompt: 'select_account',
    }).toString();
    res.redirect(302, url.toString());
  });

  async function findOrCreateGoogleUser({ sub, email, name }) {
    const byGoogle = await pool.query('SELECT id, username, email, role, avatar, email_verified FROM users WHERE google_id=$1', [sub]);
    if (byGoogle.rows.length) return byGoogle.rows[0];

    // Same email already registered: link it (Google has confirmed the address)
    const byEmail = await pool.query(
      `UPDATE users SET google_id=$1, email_verified=true WHERE LOWER(email)=LOWER($2)
       RETURNING id, username, email, role, avatar, email_verified`, [sub, email]);
    if (byEmail.rows.length) return byEmail.rows[0];

    const base = (String(name || email.split('@')[0]).normalize('NFKD').replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^[_.-]+|[_.-]+$/g, '') || 'gardener').slice(0, 24).padEnd(3, '0');
    for (let i = 0; i < 6; i++) {
      const username = i === 0 ? base : `${base}_${crypto.randomInt(100, 9999)}`;
      const { rows } = await pool.query(
        `INSERT INTO users (id, username, email, password, role, google_id, email_verified, created_at)
         VALUES (gen_random_uuid(), $1, $2, NULL, 'user', $3, true, NOW())
         ON CONFLICT DO NOTHING
         RETURNING id, username, email, role, avatar, email_verified`, [username, email.toLowerCase(), sub]);
      if (rows.length) { console.log(`✅ Registered with Google: ${username}`); return rows[0]; }
    }
    throw new Error('Could not create your account. Please try again.');
  }

  app.get('/api/auth/google/callback', async (req, res) => {
    let state = null;
    try { state = jwt.verify(String(req.query.state ?? ''), JWT_SECRET); } catch { /* handled below */ }

    const fail = message => {
      console.warn(`🔒 Google sign-in failed: ${message}`);
      if (state?.p === 'app' && state.a) return res.redirect(302, withParam(state.a, 'error', message));
      return res.redirect(302, withParam(state?.r ?? '/home', 'signin_error', message));
    };

    if (!state) return fail('Sign-in took too long. Please try again.');
    const cookieNonce = req.cookies?.g_nonce;
    res.clearCookie('g_nonce', { path: '/api/auth/google' });
    if (!cookieNonce || cookieNonce !== state.n) return fail('Sign-in could not be confirmed. Please try again (and allow cookies).');
    if (req.query.error) return fail(req.query.error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in failed.');
    if (!req.query.code) return fail('Google did not return a sign-in code.');

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: String(req.query.code), client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET,
          redirect_uri: REDIRECT_URI, grant_type: 'authorization_code',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const tokens = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokens.id_token) return fail('Google sign-in failed. Please try again.');

      // The ID token came straight from Google over HTTPS in exchange for our
      // client secret, so its contents can be trusted (OpenID Connect §3.1.3.7);
      // still check who it was issued for and that it is current.
      const claims = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64url').toString('utf8'));
      if (claims.aud !== GOOGLE_ID || !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || claims.exp * 1000 < Date.now())
        return fail('Google sign-in could not be verified.');
      if (!claims.email || claims.email_verified !== true) return fail('Your Google account email is not verified.');

      const user = await findOrCreateGoogleUser({ sub: String(claims.sub), email: claims.email, name: claims.name });
      console.log(`✅ Google sign-in: ${user.username} (${user.id})`);

      if (state.p === 'app') {
        const code = b64url(crypto.randomBytes(32));
        handoffs.set(code, { userId: user.id, challenge: state.c, exp: Date.now() + 2 * 60_000 });
        for (const [k, v] of handoffs) if (v.exp < Date.now()) handoffs.delete(k);
        return res.redirect(302, withParam(state.a, 'code', code));
      }
      sendAuthCookie(res, signToken(user.id));
      return res.redirect(302, state.r);
    } catch (err) {
      console.error('Google callback error:', err.message);
      return fail('Google sign-in failed. Please try again.');
    }
  });

  // The app swaps its one-time code (plus the PKCE secret only it knows) for a login token
  app.post('/api/auth/google/exchange', async (req, res) => {
    const code = String(req.body?.code ?? '');
    const verifier = String(req.body?.verifier ?? '');
    const entry = handoffs.get(code);
    handoffs.delete(code);
    if (!entry || entry.exp < Date.now() || sha256b64url(verifier) !== entry.challenge)
      return res.status(400).json({ error: 'Google sign-in expired. Please try again.' });
    try {
      const { rows: [user] } = await pool.query('SELECT id, username, email, role, avatar, email_verified FROM users WHERE id=$1', [entry.userId]);
      if (!user) return res.status(404).json({ error: 'Account not found' });
      return signInResponse(res, user);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
}
