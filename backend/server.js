// server.js — Amar Gram backend (Express API)
// Install deps:
//   npm install express cors pg formidable dotenv bcryptjs jsonwebtoken cookie-parser @vercel/blob

import express           from 'express';
import cors              from 'cors';
import cookieParser      from 'cookie-parser';
import { Pool }          from 'pg';
import formidable        from 'formidable';
import fs                from 'fs/promises';
import fsSync            from 'fs';
import path              from 'path';
import { fileURLToPath } from 'url';
import bcrypt            from 'bcryptjs';
import jwt               from 'jsonwebtoken';
import dotenv            from 'dotenv';
import crypto            from 'crypto';
import { put, del }      from '@vercel/blob';
import { notifyPaymentDecision, notificationStatus } from './notify.js';
import { registerAccountRoutes, userPayload } from './accounts.js';
import { registerStockRoutes, takeStock, returnStock, groceryFields } from './stock.js';
import { registerFulfilmentRoutes, whatsappNumber, cancellableSql } from './fulfilment.js';
import { registerSellerRoutes, VISIBLE_SQL } from './sellers.js';
import { checkDelivery, deliverySettings } from './geo.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
const app        = express();
const PORT       = process.env.PORT || 3000;
const IS_PROD    = process.env.NODE_ENV === 'production';
const PUBLIC_DIR = path.join(__dirname, 'public');

// A known default secret would let anyone forge login tokens, so it is only
// allowed in development. In production the server refuses to start without one.
const JWT_SECRET = process.env.JWT_SECRET || (IS_PROD ? null : 'cactusmart_dev_secret_change_in_prod');
if (!JWT_SECRET) {
  console.error('❌ JWT_SECRET is not set. Refusing to start in production without it.');
  process.exit(1);
}

// ── Store pricing rules. All money is Indian rupees (INR). ──
// The website and app read these from GET /api/config, so this is the only
// place they are defined. Override them in .env without touching code.
function numEnv(key, fallback) {
  const v = parseFloat(process.env[key] ?? '');
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}
const CURRENCY                 = 'INR';
const SHIPPING_FREE_FROM       = numEnv('SHIPPING_FREE_FROM', 999);  // free shipping at/above this subtotal (₹)
const SHIPPING_FEE             = numEnv('SHIPPING_FEE', 99);         // otherwise this fee (₹)
const TAX_RATE                 = numEnv('TAX_RATE', 0);              // e.g. 0.05 = 5%. Ask your accountant.
const SHIPPING_THRESHOLD_CENTS = Math.round(SHIPPING_FREE_FROM * 100); // "cents" = paise
const SHIPPING_COST_CENTS      = Math.round(SHIPPING_FEE * 100);
// 'razorpay'  = paid online through Razorpay (UPI, cards, netbanking, wallets)
// 'googlepay' = manual UPI transfer; the customer enters the UTR and an admin verifies it
const PAYMENT_METHODS          = ['razorpay', 'googlepay'];
const EMAIL_RE                 = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Shop's UPI ID for manual UPI payments (e.g. amargram@okaxis). Shared with the
// website and the mobile app through GET /api/config, so it is set in ONE place.
const UPI_ID = (() => {
  const v = (process.env.UPI_ID ?? '').trim();
  if (v && !/^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(v)) {
    console.warn(`⚠️  UPI_ID "${v}" doesn't look like a UPI ID (name@bank), so it is ignored.`);
    return null;
  }
  return v || null;
})();

// ── Razorpay (https://razorpay.com/docs/api) ──
const RAZORPAY_KEY_ID          = (process.env.RAZORPAY_KEY_ID ?? '').trim();
const RAZORPAY_KEY_SECRET      = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
const RAZORPAY_WEBHOOK_SECRET  = (process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim();
const RAZORPAY_API_BASE        = (process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com').replace(/\/$/, '');
const razorpayEnabled          = () => Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET);

// ── Small shared helpers ──
const httpError         = (status, message) => Object.assign(new Error(message), { status });
// Order numbers shown to customers: AG-000123 (AG = Amar Gram)
const formatOrderNumber = id => `AG-${String(id).padStart(6, '0')}`;
const centsToNumber     = c => Math.round(c) / 100;
const toMoney           = c => (c / 100).toFixed(2);   // paise → "123.45" for NUMERIC columns

// ════════════════════════════════════════════════════════════
//  MIDDLEWARE
// ════════════════════════════════════════════════════════════
// The website normally reaches the API through its own /api proxy (no CORS needed).
// These origins are for direct calls: the local website (WEB_PORT in .env) and
// FRONTEND_URL (the live site, or e.g. the mobile app's web preview).
const WEB_PORT = parseInt(process.env.WEB_PORT, 10) || 5173;
// The website's public address: used in email links and for Google sign-in
const WEB_URL  = (process.env.FRONTEND_URL || `http://localhost:${WEB_PORT}`).trim().replace(/\/$/, '');
app.use(cors({
  origin: [
    `http://localhost:${WEB_PORT}`,
    `http://127.0.0.1:${WEB_PORT}`,
    process.env.FRONTEND_URL,
  ].filter(Boolean),
  credentials: true,
}));
// Keep the raw request bytes as well: Razorpay webhook signatures are computed
// over the exact body Razorpay sent, not over re-serialised JSON.
app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(cookieParser());
app.use(express.static(PUBLIC_DIR));

// ════════════════════════════════════════════════════════════
//  DATABASE
// ════════════════════════════════════════════════════════════
const pool = new Pool({
  connectionString: process.env.POSTGRES_URL,
  ssl: process.env.POSTGRES_URL?.includes('localhost')
    ? false
    : { rejectUnauthorized: false },
});

pool.on('connect', () => console.log('🐘 PostgreSQL connected'));
pool.on('error',  (err) => console.error('🐘 PG error:', err.message));

// ════════════════════════════════════════════════════════════
//  VERCEL BLOB HELPERS
// ════════════════════════════════════════════════════════════

/**
 * Upload a single image file to Vercel Blob.
 * Returns the public CDN URL (e.g. https://xxxx.public.blob.vercel-storage.com/photo.jpg)
 * Falls back gracefully if BLOB_READ_WRITE_TOKEN is missing (dev mode).
 */
async function uploadToBlob(file) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    // Dev fallback: copy to public/images/ and return a local /images/ URL
    const uploadDir = path.join(__dirname, 'public', 'images');
    await fs.mkdir(uploadDir, { recursive: true });
    const filename  = `${Date.now()}_${file.originalFilename || path.basename(file.filepath)}`;
    const destPath  = path.join(uploadDir, filename);
    await fs.copyFile(file.filepath, destPath);
    console.warn('⚠️  BLOB_READ_WRITE_TOKEN not set — saved locally:', filename);
    return `/images/${filename}`;
  }

  const buffer   = await fs.readFile(file.filepath);
  const filename = `cactus/${Date.now()}_${file.originalFilename || 'image'}`;
  const blob     = await put(filename, buffer, {
    access:      'public',
    contentType: file.mimetype || 'image/jpeg',
    token:       process.env.BLOB_READ_WRITE_TOKEN,
  });
  console.log(`☁️  Blob uploaded: ${blob.url}`);
  return blob.url;
}

/**
 * Delete a blob URL from Vercel Blob storage.
 * Silently skips local /images/ URLs (dev mode).
 */
async function deleteFromBlob(url) {
  if (!url) return;
  if (!url.startsWith('http') || !process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    await del(url, { token: process.env.BLOB_READ_WRITE_TOKEN });
    console.log(`🗑️  Blob deleted: ${url}`);
  } catch (err) {
    console.warn(`⚠️  Could not delete blob ${url}:`, err.message);
  }
}

// ════════════════════════════════════════════════════════════
//  AUTH HELPERS
// ════════════════════════════════════════════════════════════
function signToken(userId) {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '7d' });
}

function sendAuthCookie(res, token) {
  res.cookie('auth_token', token, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge:   7 * 24 * 60 * 60 * 1000,
  });
}

function authenticate(req, res, next) {
  try {
    const token =
      req.cookies?.auth_token ??
      req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      console.warn(`🔒 Unauthenticated request: ${req.method} ${req.path}`);
      return res.status(401).json({ error: 'Not authenticated — please log in' });
    }
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId    = payload.sub;
    next();
  } catch (err) {
    console.warn(`🔒 Invalid token: ${err.message}`);
    return res.status(401).json({ error: 'Invalid or expired session — please log in again' });
  }
}

async function getRole(userId) {
  const { rows } = await pool.query('SELECT role FROM users WHERE id::text=$1', [userId]);
  return rows[0]?.role ?? null;
}

// Must run AFTER authenticate. The role is read from the database on every
// request (the token only holds the user id), so promoting or demoting an
// admin takes effect immediately.
async function requireAdmin(req, res, next) {
  try {
    if ((await getRole(req.userId)) !== 'admin') {
      console.warn(`⛔ Non-admin ${req.userId} tried ${req.method} ${req.path}`);
      return res.status(403).json({ error: 'Admin access required' });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

const adminOnly = [authenticate, requireAdmin];

// Sign-up with email code, Google sign-in, stock alerts, tracking and delivery
const featureDeps = { pool, authenticate, adminOnly, getRole, signToken, sendAuthCookie, formatOrderNumber,
                      httpError, IS_PROD, JWT_SECRET, webUrl: WEB_URL };
registerAccountRoutes(app, featureDeps);
const stock  = registerStockRoutes(app, featureDeps);
const fulfil = registerFulfilmentRoutes(app, featureDeps);
const sellers = registerSellerRoutes(app, featureDeps);   // marketplace: other shops selling on Amar Gram

/** The signed-in user's id, or null (for routes that work with or without login). */
function optionalUserId(req) {
  try {
    const token = req.cookies?.auth_token ?? req.headers.authorization?.replace('Bearer ', '');
    return token ? jwt.verify(token, JWT_SECRET).sub : null;
  } catch { return null; }
}

// ════════════════════════════════════════════════════════════
//  DEBUG
// ════════════════════════════════════════════════════════════
app.get('/api/debug/images', adminOnly, async (req, res) => {
  const imgDir = path.join(PUBLIC_DIR, 'images');
  const files  = fsSync.existsSync(imgDir) ? await fs.readdir(imgDir) : [];
  res.json({
    publicDir: PUBLIC_DIR,
    imageDir:  imgDir,
    count:     files.length,
    files:     files.slice(0, 30),
    blobToken: !!process.env.BLOB_READ_WRITE_TOKEN,
  });
});

app.get('/api/ping', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// ════════════════════════════════════════════════════════════
//  AUTH — REGISTER: see accounts.js (Gmail + emailed code, Google sign-in)
// ════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════
//  AUTH — LOGIN
// ════════════════════════════════════════════════════════════
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  console.log(`🔑 Login attempt: ${email}`);

  if (!email?.trim() || !password)
    return res.status(400).json({ error: 'email and password are required' });

  try {
    const { rows } = await pool.query(
      'SELECT id, username, email, password, role, avatar, email_verified, google_id FROM users WHERE LOWER(email)=$1',
      [email.toLowerCase().trim()],
    );
    if (!rows.length)
      return res.status(401).json({ error: 'Invalid email or password' });

    const user    = rows[0];
    if (!user.password && user.google_id)
      return res.status(401).json({ error: 'This account signs in with Google. Use “Continue with Google”.' });
    // Seeded users have no password hash; treat that as a failed login, not a crash
    const isValid = user.password ? await bcrypt.compare(password, user.password) : false;
    if (!isValid)
      return res.status(401).json({ error: 'Invalid email or password' });

    const token = signToken(user.id);
    sendAuthCookie(res, token);
    console.log(`✅ Login: ${user.username} (${user.id})`);
    res.json({ user: await userPayload(pool, user), token });
  } catch (err) {
    console.error('Login error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  AUTH — LOGOUT
// ════════════════════════════════════════════════════════════
app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('auth_token');
  res.json({ message: 'Logged out' });
});

// ════════════════════════════════════════════════════════════
//  AUTH — ME (restore session)
// ════════════════════════════════════════════════════════════
app.get('/api/auth/me', authenticate, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, username, email, role, avatar, email_verified FROM users WHERE id=$1',
      [req.userId],
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json(await userPayload(pool, rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  AUTH — MY BIDS  (protected)
// ════════════════════════════════════════════════════════════
app.get('/api/auth/my-bids', authenticate, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         b.id,
         b.amount::float            AS "myAmount",
         b.placed_at                AS "placedAt",
         a.id                       AS "auctionId",
         a.current_price::float     AS "currentPrice",
         a.ends_at                  AS "endsAt",
         a.is_active                AS "isActive",
         c.id                       AS "cactusId",
         c.name                     AS "cactusName",
         (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC LIMIT 1) AS "thumbnailUrl",
         CASE
           WHEN NOT a.is_active OR a.ends_at<=NOW() THEN
             CASE WHEN b.amount>=a.current_price THEN 'won' ELSE 'lost' END
           ELSE
             CASE WHEN b.amount>=a.current_price THEN 'winning' ELSE 'outbid' END
         END AS status
       FROM bid b
       JOIN auction a ON a.id=b.auction_id
       JOIN cactus  c ON c.id=a.cactus_id
       WHERE b.user_id=$1
       ORDER BY b.placed_at DESC`,
      [req.userId],
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  AUTH — MY ORDERS  (protected)
// ════════════════════════════════════════════════════════════
app.get('/api/auth/my-orders', authenticate, async (req, res) => {
  try {
    const ordersResult = await pool.query(
      `SELECT o.id, o.status, o.status AS "orderStatus", o.payment_status AS "paymentStatus",
              o.transaction_id AS "transactionId", o.rejection_note AS "rejectionNote",
              o.total::float, o.payment_method AS "paymentMethod", o.created_at AS "createdAt",
              to_char(o.estimated_delivery, 'YYYY-MM-DD') AS "estimatedDelivery",
              (${cancellableSql}) AS "cancellable"
       FROM orders o WHERE o.user_id=$1 ORDER BY o.created_at DESC`,
      [req.userId],
    );
    if (!ordersResult.rows.length) return res.json([]);

    const orderIds    = ordersResult.rows.map(o => o.id);
    const itemsResult = await pool.query(
      `SELECT oi.order_id AS "orderId", oi.quantity, oi.unit_price::float AS "unitPrice",
              c.name, c.id AS "cactusId",
              (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC LIMIT 1) AS "thumbnailUrl"
       FROM order_items oi JOIN cactus c ON c.id=oi.cactus_id
       WHERE oi.order_id=ANY($1)`,
      [orderIds],
    );

    const itemsMap = {};
    for (const item of itemsResult.rows) {
      if (!itemsMap[item.orderId]) itemsMap[item.orderId] = [];
      itemsMap[item.orderId].push(item);
    }

    res.json(ordersResult.rows.map(o => ({
      ...o,
      items:       itemsMap[o.id] ?? [],
      orderNumber: formatOrderNumber(o.id),
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CATEGORIES
// ════════════════════════════════════════════════════════════
app.get('/api/categories', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT cat.id, cat.name, cat.name_bn AS "nameBn", cat.description,
              (SELECT COUNT(*)::int FROM cactus c WHERE c.category_id=cat.id AND NOT c.archived) AS "productCount"
       FROM categories cat
       -- hide a category whose only products are archived (kept just for old orders)
       WHERE NOT EXISTS (SELECT 1 FROM cactus c WHERE c.category_id=cat.id AND c.archived)
          OR EXISTS (SELECT 1 FROM cactus c WHERE c.category_id=cat.id AND NOT c.archived)
       ORDER BY cat.name ASC`);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CACTUS — LIST
// ════════════════════════════════════════════════════════════
app.get('/api/cactus', async (req, res) => {
  try {
    const page       = Math.max(1, parseInt(req.query.page)  || 1);
    const limit      = Math.min(parseInt(req.query.limit)    || 12, 100);
    const offset     = (page - 1) * limit;
    const categoryId = req.query.categoryId ? parseInt(req.query.categoryId) : null;
    const search     = (req.query.search ?? '').trim();
    const sort       = String(req.query.sort ?? '');

    // Archived products (old items kept only for order history) never show in the shop
    const whereParts = ['NOT c.archived', VISIBLE_SQL];
    const params     = [];
    if (categoryId) { params.push(categoryId); whereParts.push(`c.category_id=$${params.length}`); }
    if (search)     { params.push(`%${search}%`); whereParts.push(`(c.name ILIKE $${params.length} OR c.name_bn ILIKE $${params.length} OR c.sku ILIKE $${params.length} OR c.description ILIKE $${params.length})`); }

    const where       = `WHERE ${whereParts.join(' AND ')}`;
    const orderBy     = {
      'price-asc':  'c.base_price ASC, c.id ASC',
      'price-desc': 'c.base_price DESC, c.id ASC',
      'name':       'c.name ASC, c.id ASC',
      'newest':     'c.id DESC',
    }[sort] ?? 'c.sku ASC NULLS LAST, c.id ASC';   // default: the inventory sheet's order (by SKU)
    const countParams = [...params];
    params.push(limit, offset);

    const dataSql = `
      SELECT c.id, c.name, c.name_bn AS "nameBn", c.description,
             c.base_price::float AS "basePrice",
             c.pack_size AS "packSize", c.stock_qty AS "stockQty", c.sku,
             to_char(c.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
             cat.name AS "categoryName", cat.id AS "categoryId",
             COALESCE(c.rating,0)::float AS "rating",
             COALESCE(c.rating_count,0)::int AS "ratingCount",
             c.in_stock AS "inStock",
             c.seller_id AS "sellerId", (SELECT shop_name FROM sellers WHERE id=c.seller_id) AS "sellerName",
             (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl",
             CASE WHEN EXISTS (SELECT 1 FROM auction a WHERE a.cactus_id=c.id AND a.is_active=true AND a.ends_at>NOW())
               THEN true ELSE false END AS "hasAuction"
      FROM cactus c LEFT JOIN categories cat ON cat.id=c.category_id
      ${where} ORDER BY ${orderBy}
      LIMIT $${params.length-1} OFFSET $${params.length}`;

    const [data, count] = await Promise.all([
      pool.query(dataSql, params),
      pool.query(`SELECT COUNT(*)::int AS count FROM cactus c LEFT JOIN categories cat ON cat.id=c.category_id ${where}`, countParams),
    ]);

    res.json({ items: data.rows, totalCount: count.rows[0].count,
      totalPages: Math.ceil(count.rows[0].count / limit), page, pageSize: limit });
  } catch (err) {
    console.error('GET /api/cactus:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CACTUS — DETAIL
// ════════════════════════════════════════════════════════════
app.get('/api/cactus/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });
  try {
    const cactusRes = await pool.query(
      `SELECT c.id, c.name, c.name_bn AS "nameBn", c.description, c.base_price::float AS "basePrice",
              c.category_id AS "categoryId", c.created_at AS "createdAt",
              c.pack_size AS "packSize", c.stock_qty AS "stockQty", c.sku, c.archived,
              to_char(c.mfd_date, 'YYYY-MM-DD') AS "mfdDate",
              to_char(c.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
              cat.name_bn AS "categoryNameBn",
              COALESCE(c.rating,0)::float AS "rating",
              COALESCE(c.rating_count,0)::int AS "ratingCount",
              c.in_stock AS "inStock",
              cat.name AS "categoryName"
              , c.seller_id AS "sellerId", c.review_status AS "reviewStatus", c.review_note AS "reviewNote",
              s.shop_name AS "sellerName", s.city AS "sellerCity", s.state AS "sellerState",
              ${VISIBLE_SQL} AS "visible"
       FROM cactus c LEFT JOIN categories cat ON cat.id=c.category_id
       LEFT JOIN sellers s ON s.id=c.seller_id WHERE c.id=$1`, [id]);
    if (!cactusRes.rows.length) return res.status(404).json({ error: `Product ${id} not found` });
    if (!cactusRes.rows[0].visible) {
      // Waiting for review (or the seller is not approved): only its seller or an admin may preview it
      const uid = optionalUserId(req);
      const { rows: [who] } = uid ? await pool.query(
        `SELECT u.role, s.id AS seller_id FROM users u LEFT JOIN sellers s ON s.user_id=u.id WHERE u.id::text=$1`, [uid]) : { rows: [] };
      if (!(who?.role === 'admin' || (who?.seller_id && who.seller_id === cactusRes.rows[0].sellerId)))
        return res.status(404).json({ error: `Product ${id} not found` });
    }

    const mediaRes   = await pool.query(
      `SELECT id, type, url, COALESCE(sort_order,0) AS "sortOrder"
       FROM media WHERE cactus_id=$1 ORDER BY sort_order ASC NULLS LAST, id ASC`, [id]);
    const auctionRes = await pool.query(
      `SELECT a.id, a.cactus_id AS "cactusId", a.start_price::float AS "startPrice",
              a.current_price::float AS "currentPrice", a.bid_increment::float AS "bidIncrement",
              a.ends_at AS "endsAt", a.is_active AS "isActive",
              (SELECT COUNT(*)::int FROM bid WHERE auction_id=a.id) AS "totalBids"
       FROM auction a WHERE a.cactus_id=$1 AND a.is_active=true AND a.ends_at>NOW() ORDER BY a.id DESC LIMIT 1`, [id]);

    res.json({ ...cactusRes.rows[0], media: mediaRes.rows, auction: auctionRes.rows[0] ?? null });
  } catch (err) {
    console.error(`GET /api/cactus/${id}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CACTUS — CREATE  (images → Vercel Blob)
// ════════════════════════════════════════════════════════════
app.post('/api/cactus', sellers.productEditor, async (req, res) => {
  // Use a temp dir — we stream directly to Blob, no need to keep files
  const tmpDir = path.join(__dirname, 'tmp_uploads');
  await fs.mkdir(tmpDir, { recursive: true });

  const form = formidable({
    multiples:    true,
    keepExtensions: true,
    uploadDir:    tmpDir,
    maxFileSize:  10 * 1024 * 1024, // 10 MB per file
    maxFiles:     5,
  });

  form.parse(req, async (err, fields, files) => {
    if (err) return res.status(400).json({ error: err.message });

    const str          = f => (Array.isArray(f) ? f[0] : f) ?? '';
    const name         = str(fields.name)?.trim();
    const description  = str(fields.description)?.trim();
    const categoryId   = parseInt(str(fields.categoryId));
    const basePrice    = parseFloat(str(fields.basePrice));
    const forAuction   = req.isAdmin && str(fields.forAuction) === 'true';   // only admins run auctions
    const startPrice   = parseFloat(str(fields.startPrice)   || '0');
    const bidIncrement = parseFloat(str(fields.bidIncrement) || '2.5');
    const auctionHours = parseFloat(str(fields.auctionHours) || '48');
    const videoUrl     = str(fields.videoUrl)?.trim();
    const extra        = groceryFields(fields);

    if (!name || isNaN(categoryId) || isNaN(basePrice))
      return res.status(400).json({ error: 'name, categoryId and basePrice are required' });
    if (extra.error) return res.status(400).json({ error: extra.error });

    const imageFiles = Array.isArray(files.images)
      ? files.images
      : [files.images].filter(Boolean);

    console.log(`📸 Creating cactus "${name}" with ${imageFiles.length} image(s) → Vercel Blob`);

    const client = await pool.connect();
    const uploadedUrls = []; // track so we can clean up on DB failure
    try {
      await client.query('BEGIN');

      const { rows } = await client.query(
        `INSERT INTO cactus (name, description, category_id, base_price,
                             name_bn, pack_size, stock_qty, mfd_date, expiry_date, sku, in_stock,
                             seller_id, review_status)
         VALUES ($1,$2,$3,$4, $5,$6,$7::int,$8,$9,$10, COALESCE($7::int > 0, true), $11, $12) RETURNING id`,
        [name, description || null, categoryId, basePrice,
         extra.nameBn, extra.packSize, extra.stockQty, extra.mfdDate, extra.expiryDate, extra.sku,
         // A seller's product waits for an admin's review before customers see it
         req.seller?.id ?? null, req.seller ? 'pending' : 'approved'],
      );
      const cactusId = rows[0].id;

      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        if (!file || file.size === 0) continue;

        const blobUrl = await uploadToBlob(file);
        uploadedUrls.push(blobUrl);

        await client.query(
          `INSERT INTO media (cactus_id, type, url, sort_order) VALUES ($1,'Image',$2,$3)`,
          [cactusId, blobUrl, i],
        );
        // Clean up temp file
        await fs.unlink(file.filepath).catch(() => {});
      }

      if (videoUrl) {
        await client.query(
          `INSERT INTO media (cactus_id, type, url, sort_order) VALUES ($1,'Video',$2,0)`,
          [cactusId, videoUrl],
        );
      }

      if (forAuction) {
        const endsAt = new Date(Date.now() + auctionHours * 3_600_000);
        await client.query(
          `INSERT INTO auction (cactus_id, start_price, current_price, bid_increment, ends_at, is_active)
           VALUES ($1,$2,$3,$4,$5,true)`,
          [cactusId, startPrice || basePrice, startPrice || basePrice, bidIncrement, endsAt],
        );
      }

      await client.query('COMMIT');
      console.log(`✅ Cactus #${cactusId} "${name}" created with ${uploadedUrls.length} blob image(s)`);
      res.status(201).json({ id: cactusId, success: true });
    } catch (dbErr) {
      await client.query('ROLLBACK');
      // Clean up any blobs that were already uploaded
      await Promise.all(uploadedUrls.map(deleteFromBlob));
      console.error('POST /api/cactus:', dbErr.message);
      res.status(dbErr.code === '23505' ? 409 : 500).json({ error: dbErr.code === '23505' ? 'Another product already uses this SKU.' : dbErr.message });
    } finally {
      client.release();
    }
  });
});

// ════════════════════════════════════════════════════════════
//  CACTUS — UPDATE  (new images → Vercel Blob; old ones kept)
// ════════════════════════════════════════════════════════════
app.put('/api/cactus/:id', sellers.productEditor, async (req, res) => {
  const id    = parseInt(req.params.id);
  const tmpDir = path.join(__dirname, 'tmp_uploads');
  await fs.mkdir(tmpDir, { recursive: true });

  const form = formidable({
    multiples:    true,
    keepExtensions: true,
    uploadDir:    tmpDir,
    maxFileSize:  10 * 1024 * 1024,
  });

  form.parse(req, async (err, fields, files) => {
    if (err) return res.status(400).json({ error: err.message });

    const str         = f => (Array.isArray(f) ? f[0] : f) ?? '';
    const name        = str(fields.name)?.trim();
    const description = str(fields.description)?.trim();
    const categoryId  = parseInt(str(fields.categoryId));
    const basePrice   = parseFloat(str(fields.basePrice));
    const extra       = groceryFields(fields);

    if (!name || isNaN(categoryId) || isNaN(basePrice))
      return res.status(400).json({ error: 'name, categoryId and basePrice are required' });
    if (extra.error) return res.status(400).json({ error: extra.error });

    // If replaceImages=true the admin wants to swap ALL images; otherwise append
    const replaceImages = str(fields.replaceImages) === 'true';

    const imageFiles = Array.isArray(files.images)
      ? files.images.filter(f => f?.size > 0)
      : [files.images].filter(f => f?.size > 0);

    const client = await pool.connect();
    const uploadedUrls = [];
    let restocked = false;
    try {
      await client.query('BEGIN');

      const { rows: [before] } = await client.query('SELECT in_stock, stock_qty, seller_id FROM cactus WHERE id=$1 FOR UPDATE', [id]);
      if (!before) throw new Error(`Product ${id} not found`);
      if (req.seller && before.seller_id !== req.seller.id) throw httpError(403, 'You can only edit your own products');
      // Stock 0 → out of stock. New stock for a sold-out product → back in stock (and "Notify me" emails go out)
      const inStock = extra.stockQty == null ? before.in_stock
        : extra.stockQty === 0 ? false
        : before.in_stock || before.stock_qty === 0 || before.stock_qty == null;
      restocked = inStock && !before.in_stock;

      await client.query(
        `UPDATE cactus SET name=$1, description=$2, category_id=$3, base_price=$4,
                name_bn=$6, pack_size=$7, stock_qty=$8, mfd_date=$9, expiry_date=$10, sku=$11, in_stock=$12,
                review_status = CASE WHEN $13 THEN 'pending' ELSE review_status END,
                review_note   = CASE WHEN $13 THEN NULL ELSE review_note END,
                updated_at=NOW() WHERE id=$5`,
        [name, description || null, categoryId, basePrice, id,
         extra.nameBn, extra.packSize, extra.stockQty, extra.mfdDate, extra.expiryDate, extra.sku, inStock,
         Boolean(req.seller)],   // a seller's edit is reviewed again before customers see it
      );

      if (imageFiles.length > 0) {
        let oldUrls = [];
        if (replaceImages) {
          // Fetch existing blob URLs so we can delete them after commit
          const existing = await client.query(
            `SELECT url FROM media WHERE cactus_id=$1 AND type='Image'`, [id],
          );
          oldUrls = existing.rows.map(r => r.url);
          await client.query(`DELETE FROM media WHERE cactus_id=$1 AND type='Image'`, [id]);
        }

        // Upload new images
        for (let i = 0; i < imageFiles.length; i++) {
          const file = imageFiles[i];
          const blobUrl = await uploadToBlob(file);
          uploadedUrls.push(blobUrl);

          const { rows } = await client.query(
            `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM media WHERE cactus_id=$1`, [id],
          );
          await client.query(
            `INSERT INTO media (cactus_id, type, url, sort_order) VALUES ($1,'Image',$2,$3)`,
            [id, blobUrl, rows[0].next + i],
          );
          await fs.unlink(file.filepath).catch(() => {});
        }

        await client.query('COMMIT');

        // Delete old blobs AFTER successful commit
        if (replaceImages) {
          await Promise.all(oldUrls.map(deleteFromBlob));
        }
      } else {
        await client.query('COMMIT');
      }

      console.log(`✅ Product #${id} updated — ${uploadedUrls.length} new image(s)`);
      const notified = restocked ? await stock.sendRestockAlerts(id).catch(() => 0) : 0;
      res.json({ message: 'Updated successfully', notified });
    } catch (dbErr) {
      await client.query('ROLLBACK');
      await Promise.all(uploadedUrls.map(deleteFromBlob));
      console.error('PUT /api/cactus:', dbErr.message);
      res.status(dbErr.status ?? (dbErr.code === '23505' ? 409 : 500)).json({ error: dbErr.code === '23505' ? 'Another product already uses this SKU.' : dbErr.message });
    } finally {
      client.release();
    }
  });
});

// ════════════════════════════════════════════════════════════
//  CACTUS — DELETE  (also removes blobs)
// ════════════════════════════════════════════════════════════
app.delete('/api/cactus/:id', sellers.productEditor, async (req, res) => {
  const id     = parseInt(req.params.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Fetch image URLs before deleting so we can clean up blobs
    const mediaRes = await client.query(
      `SELECT url FROM media WHERE cactus_id=$1 AND type='Image'`, [id],
    );
    const imageUrls = mediaRes.rows.map(r => r.url);

    if (req.seller) {
      const { rows: [own] } = await client.query('SELECT seller_id FROM cactus WHERE id=$1', [id]);
      if (!own || own.seller_id !== req.seller.id) throw httpError(403, 'You can only delete your own products');
    }

    // A product that is part of a customer's order can't be removed (the order
    // history needs it), so it is archived instead: it disappears from the shop.
    const { rowCount: ordered } = await client.query('SELECT 1 FROM order_items WHERE cactus_id=$1 LIMIT 1', [id]);
    if (ordered) {
      const r = await client.query('UPDATE cactus SET archived=true, in_stock=false, updated_at=NOW() WHERE id=$1', [id]);
      if (!r.rowCount) throw new Error('Not found');
      await client.query('DELETE FROM cart_items WHERE cactus_id=$1', [id]);
      await client.query('COMMIT');
      console.log(`🗄️  Product #${id} archived (it appears in past orders)`);
      return res.json({ message: 'This product is in past orders, so it was hidden from the shop instead of deleted.', archived: true });
    }

    await client.query(`DELETE FROM bid     WHERE auction_id IN (SELECT id FROM auction WHERE cactus_id=$1)`, [id]);
    await client.query(`DELETE FROM auction WHERE cactus_id=$1`, [id]);
    await client.query(`DELETE FROM media   WHERE cactus_id=$1`, [id]);
    const r = await client.query(`DELETE FROM cactus WHERE id=$1`, [id]);
    if (!r.rowCount) throw new Error('Not found');

    await client.query('COMMIT');

    // Delete blobs AFTER successful DB commit
    await Promise.all(imageUrls.map(deleteFromBlob));

    console.log(`🗑️  Cactus #${id} deleted — ${imageUrls.length} blob(s) removed`);
    res.json({ message: 'Deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(err.status ?? 500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ════════════════════════════════════════════════════════════
//  ADMIN STATS
// ════════════════════════════════════════════════════════════
app.get('/api/admin/stats', adminOnly, async (req, res) => {
  try {
    const [species, auctions, bids, bidders, revenue, weekly] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS count FROM cactus`),
      pool.query(`SELECT COUNT(*)::int AS count FROM auction WHERE is_active=true AND ends_at>NOW()`),
      pool.query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(amount),0)::float AS total FROM bid WHERE placed_at>=NOW()-INTERVAL '24 hours'`),
      pool.query(`SELECT COUNT(DISTINCT user_id)::int AS count FROM bid`),
      pool.query(`SELECT COALESCE(SUM(current_price),0)::float AS total FROM auction WHERE is_active=false`),
      pool.query(`SELECT TO_CHAR(DATE_TRUNC('day',placed_at),'Dy') AS day, COALESCE(SUM(amount),0)::float AS revenue, COUNT(*)::int AS bid_count FROM bid WHERE placed_at>=NOW()-INTERVAL '7 days' GROUP BY DATE_TRUNC('day',placed_at) ORDER BY DATE_TRUNC('day',placed_at) ASC`),
    ]);
    const weekMap = {};
    for (const row of weekly.rows) weekMap[row.day] = row;
    const weeklyChart = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => ({
      day: d, revenue: parseFloat(weekMap[d]?.revenue ?? 0), bidCount: parseInt(weekMap[d]?.bid_count ?? 0),
    }));
    res.json({
      totalSpecies:   species.rows[0].count,
      liveAuctions:   auctions.rows[0].count,
      bidsToday:      bids.rows[0].count,
      bidsTodayValue: bids.rows[0].total,
      uniqueBidders:  bidders.rows[0].count,
      totalRevenue:   revenue.rows[0].total,
      weeklyChart,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  AUCTIONS — GET ALL ACTIVE
// ════════════════════════════════════════════════════════════
app.get('/api/auctions/active', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        c.id                AS "cactusId",
        c.name              AS "cactusName",
        c.description       AS "description",
        cat.name            AS "categoryName",
        c.base_price::float AS "basePrice",
        (SELECT url FROM media WHERE cactus_id = c.id AND type = 'Image'
         ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl",
        a.id                          AS "auctionId",
        a.start_price::float          AS "startPrice",
        a.current_price::float        AS "currentPrice",
        a.bid_increment::float        AS "bidIncrement",
        a.ends_at                     AS "endsAt",
        a.is_active                   AS "isActive",
        (SELECT COUNT(*)::int FROM bid WHERE auction_id = a.id) AS "totalBids"
      FROM auction a
      JOIN cactus c ON c.id = a.cactus_id
      LEFT JOIN categories cat ON cat.id = c.category_id
      WHERE a.is_active = true AND a.ends_at > NOW()
      ORDER BY a.ends_at ASC
    `);
    console.log(`GET /api/auctions/active → ${rows.length} active auctions`);
    res.json(rows);
  } catch (err) {
    console.error('GET /api/auctions/active:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  AUCTION — GET SINGLE
// ════════════════════════════════════════════════════════════
app.get('/api/auction/:cactusId', async (req, res) => {
  const cactusId = parseInt(req.params.cactusId);
  try {
    const result = await pool.query(
      `SELECT a.id, a.cactus_id AS "cactusId", a.start_price::float AS "startPrice",
              a.current_price::float AS "currentPrice", a.bid_increment::float AS "bidIncrement",
              a.ends_at AS "endsAt", a.is_active AS "isActive",
              (SELECT COUNT(*)::int FROM bid WHERE auction_id=a.id) AS "totalBids"
       FROM auction a WHERE a.cactus_id=$1 AND a.is_active=true AND a.ends_at>NOW() ORDER BY a.id DESC LIMIT 1`,
      [cactusId],
    );
    if (!result.rows.length) return res.status(404).json({ error: 'No active auction' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  AUCTION — BID  (protected)
// ════════════════════════════════════════════════════════════
app.post('/api/auction/bid', authenticate, async (req, res) => {
  const { cactusId, amount } = req.body ?? {};
  const bidAmount = parseFloat(amount);
  if (!cactusId || isNaN(bidAmount) || bidAmount <= 0)
    return res.status(400).json({ error: 'cactusId and amount are required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const aucResult = await client.query(
      `SELECT id, current_price AS "currentPrice", ends_at AS "endsAt"
       FROM auction WHERE cactus_id=$1 AND is_active=true FOR UPDATE`,
      [cactusId],
    );
    if (!aucResult.rows.length) throw new Error('No active auction');
    const auc = aucResult.rows[0];
    if (new Date(auc.endsAt) <= new Date()) throw new Error('Auction has ended');
    if (bidAmount <= parseFloat(auc.currentPrice))
      throw new Error(`Bid must exceed $${parseFloat(auc.currentPrice).toFixed(2)}`);

    const bidResult = await client.query(
      `INSERT INTO bid (auction_id, user_id, amount, placed_at)
       VALUES ($1,$2,$3,NOW()) RETURNING id, amount::float, placed_at AS "placedAt"`,
      [auc.id, req.userId, bidAmount],
    );
    await client.query(`UPDATE auction SET current_price=$1, updated_at=NOW() WHERE id=$2`, [bidAmount, auc.id]);
    await client.query('COMMIT');
    console.log(`✅ Bid $${bidAmount} placed by ${req.userId} on cactus #${cactusId}`);

    const userRes = await pool.query('SELECT username FROM users WHERE id=$1', [req.userId]);
    res.status(201).json({ ...bidResult.rows[0], username: userRes.rows[0]?.username ?? req.userId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/auction/bid:', err.message);
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ════════════════════════════════════════════════════════════
//  BID HISTORY
// ════════════════════════════════════════════════════════════
app.get('/api/auction/history/:cactusId', async (req, res) => {
  const cactusId = parseInt(req.params.cactusId);
  try {
    const result = await pool.query(
      `SELECT b.id, COALESCE(u.username, b.user_id::text) AS username,
              b.amount::float AS amount, b.placed_at AS "placedAt"
       FROM bid b JOIN auction a ON a.id=b.auction_id LEFT JOIN users u ON u.id=b.user_id
       WHERE a.cactus_id=$1 ORDER BY b.placed_at DESC LIMIT 50`,
      [cactusId],
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CART — GET  (protected)
// ════════════════════════════════════════════════════════════
app.get('/api/cart', authenticate, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ci.id, ci.quantity, c.id AS "cactusId", c.name, c.description,
              c.base_price::float AS "price", cat.name AS "categoryName", c.in_stock AS "inStock",
              c.name_bn AS "nameBn", c.pack_size AS "packSize", c.stock_qty AS "stockQty",
              (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl"
       FROM cart_items ci JOIN cactus c ON c.id=ci.cactus_id JOIN categories cat ON cat.id=c.category_id
       WHERE ci.user_id=$1 ORDER BY ci.added_at DESC`,
      [req.userId],
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CART — ADD  (protected)
// ════════════════════════════════════════════════════════════
app.post('/api/cart', authenticate, async (req, res) => {
  const { cactusId, quantity = 1 } = req.body ?? {};
  if (!cactusId) return res.status(400).json({ error: 'cactusId is required' });
  try {
    const { rows: [product] } = await pool.query(`SELECT name, in_stock, stock_qty, archived FROM cactus c WHERE id=$1 AND ${VISIBLE_SQL}`, [cactusId]);
    if (!product || product.archived) return res.status(404).json({ error: 'Product not found' });
    if (!product.in_stock || product.stock_qty === 0) return res.status(409).json({ error: `${product.name} is out of stock. Tap “Notify me” to hear when it is back.` });
    const { rows } = await pool.query(
      `INSERT INTO cart_items (user_id, cactus_id, quantity) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, cactus_id) DO UPDATE SET quantity=cart_items.quantity+EXCLUDED.quantity, added_at=NOW()
       RETURNING id, quantity`,
      [req.userId, cactusId, quantity],
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CART — UPDATE QTY  (protected)
// ════════════════════════════════════════════════════════════
app.put('/api/cart/:cactusId', authenticate, async (req, res) => {
  const cactusId = parseInt(req.params.cactusId);
  const { quantity } = req.body ?? {};
  if (!quantity || quantity < 1) return res.status(400).json({ error: 'quantity >= 1 required' });
  try {
    await pool.query(
      `UPDATE cart_items SET quantity=$1 WHERE user_id=$2 AND cactus_id=$3`,
      [quantity, req.userId, cactusId],
    );
    res.json({ message: 'Updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CART — REMOVE ITEM  (protected)
// ════════════════════════════════════════════════════════════
app.delete('/api/cart/:cactusId', authenticate, async (req, res) => {
  const cactusId = parseInt(req.params.cactusId);
  try {
    await pool.query(`DELETE FROM cart_items WHERE user_id=$1 AND cactus_id=$2`, [req.userId, cactusId]);
    res.json({ message: 'Removed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  CART — CLEAR  (protected)
// ════════════════════════════════════════════════════════════
app.delete('/api/cart', authenticate, async (req, res) => {
  try {
    await pool.query(`DELETE FROM cart_items WHERE user_id=$1`, [req.userId]);
    res.json({ message: 'Cart cleared' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  RAZORPAY HELPERS
//  Flow: server creates a Razorpay order for the server-calculated total →
//  the browser opens Razorpay Checkout → Razorpay returns a signed payment →
//  the server checks the signature (and/or the webhook) → order marked paid.
// ════════════════════════════════════════════════════════════
async function razorpayRequest(method, pathname, body) {
  let res;
  try {
    res = await fetch(`${RAZORPAY_API_BASE}${pathname}`, {
      method,
      headers: {
        Authorization:  'Basic ' + Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64'),
        'Content-Type': 'application/json',
      },
      body:   body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    console.error(`💳 Razorpay ${method} ${pathname} failed:`, err.message);
    throw httpError(502, 'Could not reach the payment provider. Please try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`💳 Razorpay ${method} ${pathname} → ${res.status}:`, data?.error?.description ?? data);
    throw httpError(502, 'The payment provider rejected the request. Please try again.');
  }
  return data;
}

/** Everything the browser needs to open Razorpay Checkout for an order row. */
function checkoutParams(order) {
  return {
    keyId:           RAZORPAY_KEY_ID,                       // public key, safe to share
    razorpayOrderId: order.razorpay_order_id,
    amount:          Math.round(parseFloat(order.total) * 100), // paise
    currency:        CURRENCY,
    name:            'Amar Gram',
    description:     `Order ${formatOrderNumber(order.id)}`,
    prefill: {
      name:    `${order.first_name} ${order.last_name}`.trim(),
      email:   order.email,
      contact: order.phone ?? '',
    },
  };
}

/** Make sure the order has a Razorpay order id (creating one if needed). */
async function ensureRazorpayOrder(db, order) {
  if (!order.razorpay_order_id) {
    const rzp = await razorpayRequest('POST', '/v1/orders', {
      amount:   Math.round(parseFloat(order.total) * 100),
      currency: CURRENCY,
      receipt:  formatOrderNumber(order.id),
      notes:    { orderId: String(order.id) },
    });
    await db.query('UPDATE orders SET razorpay_order_id=$2 WHERE id=$1', [order.id, rzp.id]);
    order.razorpay_order_id = rzp.id;
  }
  return checkoutParams(order);
}

const hmacHex = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
function safeEqual(a, b) {
  const A = Buffer.from(String(a ?? ''));
  const B = Buffer.from(String(b ?? ''));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}

/** Mark an order paid exactly once. Returns the order id if it changed. */
async function markOrderPaid(db, razorpayOrderId, paymentId, source) {
  const { rows } = await db.query(
    `UPDATE orders SET payment_status='paid', status='confirmed', razorpay_payment_id=$2
     WHERE razorpay_order_id=$1 AND payment_status='awaiting_payment'
     RETURNING id`,
    [razorpayOrderId, paymentId],
  );
  if (!rows.length) {
    const { rows: [c] } = await db.query(`SELECT id FROM orders WHERE razorpay_order_id=$1 AND status='cancelled'`, [razorpayOrderId]);
    if (c) console.warn(`⚠️  Razorpay payment ${paymentId} arrived for CANCELLED order ${formatOrderNumber(c.id)}. Check it in the Razorpay dashboard.`);
  }
  if (rows.length) {
    console.log(`💳 Order ${formatOrderNumber(rows[0].id)} PAID via Razorpay (${source}) — ${paymentId}`);
    fulfil.orderConfirmed(rows[0].id, { announce: true });   // timeline + live update + email to the shop
  }
  return rows[0]?.id ?? null;
}

// ════════════════════════════════════════════════════════════
//  STORE CONFIG  (public) — currency, shipping and tax for display
// ════════════════════════════════════════════════════════════
app.get('/api/config', (req, res) => {
  res.json({
    currency:         CURRENCY,
    shippingFreeFrom: SHIPPING_FREE_FROM,
    shippingFee:      SHIPPING_FEE,
    taxRate:          TAX_RATE,
    onlinePayments:   razorpayEnabled(),
    razorpayKeyId:    razorpayEnabled() ? RAZORPAY_KEY_ID : null,
    upiId:            UPI_ID,   // for manual UPI payments; null when not set
    googleSignIn:     app.locals.google.enabled(),
    googleStartUrl:   app.locals.google.enabled() ? app.locals.google.startUrl() : null,
    deliveryCheck:    deliverySettings().enabled,      // false until NURSERY_LAT/NURSERY_LNG are set
    deliveryRadiusKm: deliverySettings().radiusKm,
    whatsappNumber:   whatsappNumber(),                // digits with country code, or null
  });
});

// ════════════════════════════════════════════════════════════
//  ORDERS — CREATE  (protected)
// ════════════════════════════════════════════════════════════
// Prices, shipping and tax are ALWAYS computed here from the database.
// Anything price-related sent by the browser is ignored, so a user cannot
// edit the request and pay less.
app.post('/api/orders', authenticate, async (req, res) => {
  const { items, address, paymentMethod, transactionId, location } = req.body ?? {};

  console.log(`📦 POST /api/orders — user: ${req.userId}, items: ${items?.length}`);

  if (!Array.isArray(items) || !items.length)
    return res.status(400).json({ error: 'items array is required' });
  if (!address || typeof address !== 'object')
    return res.status(400).json({ error: 'address is required' });
  if (!PAYMENT_METHODS.includes(paymentMethod))
    return res.status(400).json({ error: `paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}` });

  const missing = ['firstName', 'lastName', 'email', 'line1', 'city', 'state', 'zip']
    .filter(k => !String(address[k] ?? '').trim());
  if (missing.length)
    return res.status(400).json({ error: `Missing address fields: ${missing.join(', ')}` });
  if (!EMAIL_RE.test(String(address.email).trim()))
    return res.status(400).json({ error: 'Invalid email address' });

  // Merge duplicate lines and validate quantities
  const qtyById = new Map();
  for (const it of items) {
    const id  = Number(it?.cactusId);
    const qty = Number(it?.quantity);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 99)
      return res.status(400).json({ error: 'Each item needs a valid cactusId and a quantity between 1 and 99' });
    qtyById.set(id, (qtyById.get(id) ?? 0) + qty);
  }

  // Google Pay (UPI) orders are verified by an admin using the transaction ID (UTR)
  const txId = typeof transactionId === 'string' ? transactionId.trim().slice(0, 100) : '';
  if (paymentMethod === 'googlepay' && !txId)
    return res.status(400).json({ error: 'Google Pay orders need the UPI transaction ID (UTR)' });
  if (paymentMethod === 'razorpay' && !razorpayEnabled())
    return res.status(503).json({ error: 'Online payments are not set up yet. Please try again later.' });

  // We deliver only within DELIVERY_RADIUS_KM (40 km) of the shop
  const area = await checkDelivery({ address, location });
  if (!area.ok) return res.status(400).json({ error: area.message, code: 'OUTSIDE_DELIVERY_AREA', distanceKm: area.distanceKm, radiusKm: area.radiusKm });

  // Every order starts unpaid. Razorpay orders become 'paid' only after the
  // payment signature is verified (or Razorpay's webhook confirms it); manual
  // Google Pay orders become 'paid' only when an admin approves them.
  const orderStatus   = 'pending';
  const paymentStatus = paymentMethod === 'razorpay' ? 'awaiting_payment' : 'pending_verification';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const ids = [...qtyById.keys()];
    const { rows: priced } = await client.query(
      `SELECT c.id, c.name, c.base_price, c.in_stock, c.stock_qty, c.archived OR NOT ${VISIBLE_SQL} AS archived,
              COALESCE(c.expiry_date < CURRENT_DATE, false) AS expired,
              c.seller_id, (SELECT commission_rate FROM sellers WHERE id=c.seller_id) AS commission_rate
       FROM cactus c WHERE c.id = ANY($1::int[]) FOR UPDATE OF c`,
      [ids],
    );
    if (priced.length !== ids.length || priced.some(r => r.archived))
      throw httpError(400, 'One or more items in your cart are no longer sold');
    const soldOut = priced.filter(r => !r.in_stock || r.stock_qty === 0 || r.expired).map(r => r.name);
    if (soldOut.length)
      throw httpError(409, `Out of stock: ${soldOut.join(', ')}. Please remove ${soldOut.length > 1 ? 'them' : 'it'} from your cart.`);
    const short = priced.filter(r => r.stock_qty != null && r.stock_qty < qtyById.get(r.id));
    if (short.length)
      throw httpError(409, `Not enough stock: ${short.map(r => `${r.name} (only ${r.stock_qty} left)`).join(', ')}. Please lower the quantity in your cart.`);

    // Work in whole paise to avoid floating-point rounding errors
    const priceCents    = new Map(priced.map(r => [r.id, Math.round(parseFloat(r.base_price) * 100)]));
    const subtotalCents = ids.reduce((sum, id) => sum + priceCents.get(id) * qtyById.get(id), 0);
    const shippingCents = subtotalCents >= SHIPPING_THRESHOLD_CENTS ? 0 : SHIPPING_COST_CENTS;
    const taxCents      = Math.round(subtotalCents * TAX_RATE);
    const totalCents    = subtotalCents + shippingCents + taxCents;

    const { rows } = await client.query(
      `INSERT INTO orders
         (user_id, status, payment_status, transaction_id,
          subtotal, shipping, tax, total, payment_method,
          first_name, last_name, email, phone,
          address_line1, address_line2, city, state, zip, country,
          delivery_lat, delivery_lng, distance_km)
       VALUES ($1,$2,$3,$4, $5,$6,$7,$8,$9, $10,$11,$12,$13, $14,$15,$16,$17,$18,$19, $20,$21,$22)
       RETURNING id`,
      [
        req.userId, orderStatus, paymentStatus, txId || null,
        toMoney(subtotalCents), toMoney(shippingCents), toMoney(taxCents), toMoney(totalCents), paymentMethod,
        String(address.firstName).trim(), String(address.lastName).trim(),
        String(address.email).trim().toLowerCase(), String(address.phone ?? '').trim() || null,
        String(address.line1).trim(), String(address.line2 ?? '').trim() || null,
        String(address.city).trim(), String(address.state).trim(), String(address.zip).trim(),
        String(address.country ?? 'IN').trim().slice(0, 10) || 'IN',
        area.point?.lat ?? null, area.point?.lng ?? null, area.distanceKm,
      ],
    );

    const orderId = rows[0].id;
    const sellerOf = new Map(priced.map(r => [r.id, r]));   // seller + commission of each product, kept with the sale
    for (const id of ids) {
      await client.query(
        `INSERT INTO order_items (order_id, cactus_id, quantity, unit_price, seller_id, commission_rate, commission_amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [orderId, id, qtyById.get(id), toMoney(priceCents.get(id)),
         sellerOf.get(id)?.seller_id ?? null, sellerOf.get(id)?.commission_rate ?? null,
         sellerOf.get(id)?.seller_id ? toMoney(Math.round(priceCents.get(id) * qtyById.get(id) * Number(sellerOf.get(id).commission_rate))) : null],
      );
    }
    await takeStock(client, orderId);

    // Ask Razorpay to open a payment order for the amount WE calculated.
    // If Razorpay is unreachable, the whole order is rolled back.
    let razorpay = null;
    if (paymentMethod === 'razorpay') {
      const { rows: [order] } = await client.query('SELECT * FROM orders WHERE id=$1', [orderId]);
      razorpay = await ensureRazorpayOrder(client, order);
    }

    await client.query('COMMIT');
    const orderNumber = formatOrderNumber(orderId);
    console.log(`🎉 Order ${orderNumber} saved — ${ids.length} items — total ₹${toMoney(totalCents)} — ${paymentStatus}${area.distanceKm != null ? ` — ${area.distanceKm} km away` : ''}`);
    // Google Pay orders need the admin to check the payment: tell them now.
    // (Razorpay orders are announced once they are paid.)
    if (paymentMethod === 'googlepay') fulfil.announceNewOrder(orderId);
    res.status(201).json({
      id: orderId, orderNumber, status: orderStatus, paymentStatus,
      subtotal: centsToNumber(subtotalCents), shipping: centsToNumber(shippingCents),
      tax: centsToNumber(taxCents), total: centsToNumber(totalCents),
      razorpay,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ POST /api/orders error:', err.message);
    res.status(err.status ?? 500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ════════════════════════════════════════════════════════════
//  ORDERS — GET ONE  (owner or admin)
//  Used by the order-confirmation page, so it survives a refresh.
// ════════════════════════════════════════════════════════════
app.get('/api/orders/:id', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid order id' });
  try {
    const { rows } = await pool.query('SELECT * FROM orders WHERE id=$1', [id]);
    const o = rows[0];
    // Answer 404 (not 403) for other people's orders so ids can't be probed
    if (!o || (o.user_id !== req.userId && (await getRole(req.userId)) !== 'admin'))
      return res.status(404).json({ error: 'Order not found' });

    const items = await pool.query(
      `SELECT oi.cactus_id AS "cactusId", c.name, oi.quantity, oi.unit_price::float AS "unitPrice",
              (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl"
       FROM order_items oi JOIN cactus c ON c.id=oi.cactus_id
       WHERE oi.order_id=$1 ORDER BY oi.id`,
      [id],
    );
    res.json({
      id: o.id,
      orderNumber:   formatOrderNumber(o.id),
      status:        o.status,
      paymentStatus: o.payment_status,
      paymentMethod: o.payment_method,
      transactionId: o.transaction_id,
      razorpayPaymentId: o.razorpay_payment_id ?? null,
      rejectionNote: o.rejection_note,
      subtotal: parseFloat(o.subtotal), shipping: parseFloat(o.shipping),
      tax:      parseFloat(o.tax),      total:    parseFloat(o.total),
      createdAt: o.created_at,
      address: {
        firstName: o.first_name, lastName: o.last_name, email: o.email, phone: o.phone,
        line1: o.address_line1, line2: o.address_line2,
        city: o.city, state: o.state, zip: o.zip, country: o.country,
      },
      items: items.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  ORDERS — GET USER ORDERS  (protected)
// ════════════════════════════════════════════════════════════
app.get('/api/orders', authenticate, async (req, res) => {
  try {
    const ordersResult = await pool.query(
      `SELECT o.id, o.status, o.status AS "orderStatus", o.payment_status AS "paymentStatus",
              o.transaction_id AS "transactionId", o.rejection_note AS "rejectionNote",
              o.total::float, o.payment_method AS "paymentMethod", o.created_at AS "createdAt",
              to_char(o.estimated_delivery, 'YYYY-MM-DD') AS "estimatedDelivery",
              (${cancellableSql}) AS "cancellable"
       FROM orders o WHERE o.user_id=$1 ORDER BY o.created_at DESC`,
      [req.userId],
    );
    if (!ordersResult.rows.length) return res.json([]);
    const orderIds    = ordersResult.rows.map(o => o.id);
    const itemsResult = await pool.query(
      `SELECT oi.order_id AS "orderId", oi.quantity, oi.unit_price::float AS "unitPrice",
              c.name, c.id AS "cactusId",
              (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl"
       FROM order_items oi JOIN cactus c ON c.id=oi.cactus_id WHERE oi.order_id=ANY($1)`,
      [orderIds],
    );
    const map = {};
    for (const item of itemsResult.rows) {
      if (!map[item.orderId]) map[item.orderId] = [];
      map[item.orderId].push(item);
    }
    res.json(ordersResult.rows.map(o => ({
      ...o,
      items:       map[o.id] ?? [],
      orderNumber: formatOrderNumber(o.id),
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ════════════════════════════════════════════════════════════
//  PAYMENTS — RAZORPAY
// ════════════════════════════════════════════════════════════

// (Re)open payment for an unpaid order, e.g. after the customer closed the
// Razorpay window. Returns the same Razorpay order, so no duplicate is made.
app.post('/api/orders/:id/pay', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid order id' });
  try {
    const { rows: [order] } = await pool.query('SELECT * FROM orders WHERE id=$1', [id]);
    if (!order || order.user_id !== req.userId) return res.status(404).json({ error: 'Order not found' });
    if (order.status === 'cancelled')          return res.status(409).json({ error: 'This order was cancelled' });
    if (order.payment_method !== 'razorpay')   return res.status(400).json({ error: 'This order is not paid through Razorpay' });
    if (order.payment_status === 'paid')       return res.status(409).json({ error: 'This order is already paid' });
    if (order.payment_status !== 'awaiting_payment')
      return res.status(409).json({ error: `This order can't be paid (${order.payment_status})` });
    if (!razorpayEnabled()) return res.status(503).json({ error: 'Online payments are not set up yet.' });
    res.json({ orderId: order.id, razorpay: await ensureRazorpayOrder(pool, order) });
  } catch (err) {
    res.status(err.status ?? 500).json({ error: err.message });
  }
});

// Called by the browser right after Razorpay Checkout succeeds.
// The signature proves the payment came from Razorpay for THIS Razorpay order.
app.post('/api/payments/razorpay/verify', authenticate, async (req, res) => {
  const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body ?? {};
  if (!Number.isInteger(Number(orderId)) || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature)
    return res.status(400).json({ error: 'orderId, razorpayOrderId, razorpayPaymentId and razorpaySignature are required' });
  if (!razorpayEnabled()) return res.status(503).json({ error: 'Online payments are not set up yet.' });
  try {
    const { rows: [order] } = await pool.query('SELECT * FROM orders WHERE id=$1', [Number(orderId)]);
    if (!order || order.user_id !== req.userId) return res.status(404).json({ error: 'Order not found' });
    if (order.razorpay_order_id !== razorpayOrderId)
      return res.status(400).json({ error: 'Payment does not belong to this order' });

    const expected = hmacHex(RAZORPAY_KEY_SECRET, `${razorpayOrderId}|${razorpayPaymentId}`);
    if (!safeEqual(expected, razorpaySignature)) {
      console.warn(`⛔ Bad Razorpay signature for order ${formatOrderNumber(order.id)}`);
      return res.status(400).json({ error: 'Payment verification failed' });
    }

    await markOrderPaid(pool, razorpayOrderId, razorpayPaymentId, 'checkout');
    res.json({ paid: true, orderId: order.id, orderNumber: formatOrderNumber(order.id) });
  } catch (err) {
    res.status(err.status ?? 500).json({ error: err.message });
  }
});

// Razorpay → server notification (set it up in Dashboard → Webhooks).
// A safety net: marks the order paid even if the customer's browser closed
// before /verify was called. Events: payment.captured, order.paid.
app.post('/api/payments/razorpay/webhook', async (req, res) => {
  if (!RAZORPAY_WEBHOOK_SECRET) return res.status(503).json({ error: 'Webhook secret not configured' });
  const signature = req.get('x-razorpay-signature');
  if (!req.rawBody || !signature || !safeEqual(hmacHex(RAZORPAY_WEBHOOK_SECRET, req.rawBody), signature)) {
    console.warn('⛔ Rejected Razorpay webhook with an invalid signature');
    return res.status(400).json({ error: 'Invalid signature' });
  }
  try {
    const { event, payload } = req.body ?? {};
    const payment = payload?.payment?.entity;
    if (event === 'payment.captured' && payment?.order_id) {
      await markOrderPaid(pool, payment.order_id, payment.id, 'webhook');
    } else if (event === 'order.paid' && payload?.order?.entity?.id) {
      await markOrderPaid(pool, payload.order.entity.id, payment?.id ?? null, 'webhook');
    } else if (event === 'payment.failed') {
      console.warn(`💳 Razorpay payment failed for ${payment?.order_id}: ${payment?.error_description ?? 'unknown reason'}`);
    }
    res.json({ ok: true }); // 2xx tells Razorpay not to retry
  } catch (err) {
    console.error('Razorpay webhook error:', err.message);
    res.status(500).json({ error: 'Webhook processing failed' }); // Razorpay will retry
  }
});

// ════════════════════════════════════════════════════════════
//  ADMIN — PAYMENT VERIFICATION  (Google Pay / UPI orders)
// ════════════════════════════════════════════════════════════
app.get('/api/admin/pending-payments', adminOnly, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT o.id, o.user_id AS "userId", COALESCE(u.username, o.user_id) AS username, o.email,
             o.total::float AS total, o.payment_method AS "paymentMethod",
             o.transaction_id AS "transactionId", o.payment_status AS "paymentStatus",
             o.status AS "orderStatus", o.created_at AS "createdAt",
             o.first_name AS "firstName", o.last_name AS "lastName",
             o.phone, o.city, o.country,
             (SELECT json_agg(json_build_object('name', c.name, 'quantity', oi.quantity,
                                                'unitPrice', oi.unit_price::float) ORDER BY oi.id)
                FROM order_items oi JOIN cactus c ON c.id = oi.cactus_id
               WHERE oi.order_id = o.id) AS items
      FROM orders o
      LEFT JOIN users u ON u.id::text = o.user_id
      WHERE o.payment_status = 'pending_verification' AND o.status <> 'cancelled'
      ORDER BY o.created_at ASC`);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/payment-audit/:orderId', adminOnly, async (req, res) => {
  const orderId = Number(req.params.orderId);
  if (!Number.isInteger(orderId)) return res.status(400).json({ error: 'Invalid order id' });
  try {
    const { rows } = await pool.query(
      `SELECT pa.id, pa.action, pa.note, pa.created_at AS "createdAt",
              COALESCE(u.username, 'deleted user') AS "adminUsername"
       FROM payment_audit pa LEFT JOIN users u ON u.id = pa.admin_id
       WHERE pa.order_id = $1 ORDER BY pa.created_at DESC`,
      [orderId],
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/verify-payment', adminOnly, async (req, res) => {
  const { orderId, action } = req.body ?? {};
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
  if (!Number.isInteger(Number(orderId)))
    return res.status(400).json({ error: 'orderId is required' });
  if (!['approved', 'rejected'].includes(action))
    return res.status(400).json({ error: "action must be 'approved' or 'rejected'" });
  if (action === 'rejected' && !note)
    return res.status(400).json({ error: 'A reason is required when rejecting a payment' });

  const client = await pool.connect();
  let order;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [Number(orderId)]);
    order = rows[0];
    if (!order) throw httpError(404, 'Order not found');
    if (order.status === 'cancelled') throw httpError(409, 'The customer cancelled this order');
    if (order.payment_status !== 'pending_verification')
      throw httpError(409, `This payment was already processed (${order.payment_status})`);

    const approved = action === 'approved';
    await client.query(
      `UPDATE orders SET payment_status=$2, status=$3, rejection_note=$4 WHERE id=$1`,
      [order.id, approved ? 'paid' : 'rejected', approved ? 'confirmed' : 'payment_failed', approved ? null : note],
    );
    if (!approved) await returnStock(client, order.id);
    await client.query(
      'INSERT INTO payment_audit (order_id, admin_id, action, note) VALUES ($1,$2,$3,$4)',
      [order.id, req.userId, action, note || null],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(err.status ?? 500).json({ error: err.message });
  } finally {
    client.release();
  }

  console.log(`💳 Order ${formatOrderNumber(order.id)} payment ${action} by ${req.userId}`);
  res.json({ message: `Payment ${action}`, orderId: order.id });
  if (action === 'approved') fulfil.orderConfirmed(order.id, { announce: false });
  else fulfil.broadcast(order.id);

  // Email/SMS are best-effort: a mail outage must not undo the admin's decision
  notifyPaymentDecision(order, action, note).catch(err =>
    console.warn('⚠️  Notification error:', err.message));
});

// ════════════════════════════════════════════════════════════
//  START
// ════════════════════════════════════════════════════════════
app.listen(PORT, () => {
  console.log(`🧺 Amar Gram API  →  http://localhost:${PORT}   (website: http://localhost:${WEB_PORT})`);
  console.log(`📁 Static files    →  ${PUBLIC_DIR}`);
  console.log(`☁️  Vercel Blob     →  ${process.env.BLOB_READ_WRITE_TOKEN ? 'ENABLED ✅' : 'NOT SET — using local fallback ⚠️'}`);
  console.log(`🔑 JWT secret set  →  ${process.env.JWT_SECRET ? 'YES ✅' : 'default dev secret (never use in production!)'}`);
  console.log(`📧 Notifications   →  email ${notificationStatus().email ? 'ON' : 'off'}, SMS ${notificationStatus().sms ? 'ON' : 'off'}`);
  console.log(`💳 Razorpay        →  ${razorpayEnabled() ? `ON (${RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'LIVE keys' : 'test keys'})` : 'NOT SET — online payments disabled ⚠️'}${razorpayEnabled() && !RAZORPAY_WEBHOOK_SECRET ? ', webhook secret missing' : ''}`);
  console.log(`🧾 Pricing         →  free shipping from ₹${SHIPPING_FREE_FROM}, else ₹${SHIPPING_FEE}; tax ${TAX_RATE * 100}%`);
  console.log(`🏦 Manual UPI      →  ${UPI_ID ? `ON (${UPI_ID})` : 'no UPI_ID set'}`);
  console.log(`🔐 Google sign-in  →  ${app.locals.google.enabled() ? `ON (callback ${new URL('/api/auth/google/callback', app.locals.google.startUrl()).href})` : 'off (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)'}`);
  const area = deliverySettings();
  console.log(`📍 Delivery area   →  ${area.enabled ? `within ${area.radiusKm} km of ${area.base.lat}, ${area.base.lng}` : 'check OFF — set NURSERY_LAT and NURSERY_LNG ⚠️'}`);
  console.log(`💬 WhatsApp help   →  ${whatsappNumber() ? `+${whatsappNumber()}` : 'no WHATSAPP_NUMBER set'}`);
  console.log(`🌐 Website address →  ${WEB_URL}  (used in email links)`);
  console.log(`🔍 Ping test       →  http://localhost:${PORT}/api/ping`);
});
