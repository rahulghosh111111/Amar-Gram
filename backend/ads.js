// ads.js — sellers pay to show their products first (sponsored products).
//
//  Seller : picks one of their live products, offers a monthly price
//           (≥ AD_MIN_MONTHLY_RATE, default ₹70) for 1–12 months, pays by UPI
//           to the shop's UPI_ID and enters the transaction reference.
//  Admin  : checks the payment and approves (the ad starts now and runs for
//           the chosen months) or rejects with a reason.
//  Shop   : active ads appear in the home page slides and at the top of the
//           product lists; the highest monthly price comes first.

import { VISIBLE_SQL } from './sellers.js';

const env = key => (process.env[key] ?? '').trim();

/** Lowest monthly price a seller may offer (₹). */
export function adMinMonthly() {
  const n = Number(env('AD_MIN_MONTHLY_RATE'));
  return Number.isFinite(n) && n > 0 ? n : 70;
}

/** SQL expression: the highest active ad price for product `c` (NULL when not sponsored). */
export const AD_BID_SQL = `(SELECT MAX(pa.monthly_bid) FROM product_ads pa
  WHERE pa.cactus_id = c.id AND pa.status = 'active' AND pa.ends_at > NOW())`;

/** SQL condition for an ad row `pa` that is running right now. */
const LIVE = `pa.status = 'active' AND pa.ends_at > NOW()`;

export function registerAdRoutes(app, { pool, authenticate, adminOnly, httpError }) {
  async function approvedSeller(req, res, next) {
    try {
      const { rows: [s] } = await pool.query('SELECT * FROM sellers WHERE user_id::text=$1', [req.userId]);
      if (!s || s.status !== 'approved') return res.status(403).json({ error: 'Only approved sellers can advertise.' });
      req.seller = s; next();
    } catch (err) { res.status(500).json({ error: err.message }); }
  }
  const sellerOnly = [authenticate, approvedSeller];

  const adJson = r => ({
    id: r.id, cactusId: r.cactus_id, productName: r.product_name, categoryName: r.category_name,
    monthlyBid: Number(r.monthly_bid), months: r.months, amount: Number(r.amount), headline: r.headline,
    paymentRef: r.payment_ref, status: r.status === 'active' && r.ends_at && new Date(r.ends_at) <= new Date() ? 'expired' : r.status,
    reviewNote: r.review_note, startsAt: r.starts_at, endsAt: r.ends_at, createdAt: r.created_at,
    ...(r.shop_name !== undefined ? { shopName: r.shop_name, sellerId: r.seller_id } : {}),
    ...(r.rank !== undefined ? { rank: r.rank === null ? null : Number(r.rank) } : {}),
  });

  /** Current prices of running ads (highest first), so sellers know what to beat. */
  async function leaderboard(categoryId = null) {
    const { rows } = await pool.query(
      `SELECT pa.monthly_bid::float AS "monthlyBid", cat.name AS "categoryName", pa.ends_at AS "endsAt"
       FROM product_ads pa JOIN cactus c ON c.id=pa.cactus_id LEFT JOIN categories cat ON cat.id=c.category_id
       WHERE ${LIVE} ${categoryId ? 'AND c.category_id=$1' : ''}
       ORDER BY pa.monthly_bid DESC, pa.starts_at ASC LIMIT 10`, categoryId ? [categoryId] : []);
    return rows;
  }

  // ── Public: slides for the home page ───────────────────────────────────────
  app.get('/api/ads/slides', async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT DISTINCT ON (c.id) pa.id AS "adId", c.id AS "cactusId", c.name, c.name_bn AS "nameBn",
                pa.headline, pa.monthly_bid AS bid, pa.starts_at,
                c.base_price::float AS price, c.pack_size AS "packSize",
                cat.id AS "categoryId", cat.name AS "categoryName", s.shop_name AS "shopName",
                (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "imageUrl"
         FROM product_ads pa JOIN cactus c ON c.id=pa.cactus_id
         LEFT JOIN categories cat ON cat.id=c.category_id LEFT JOIN sellers s ON s.id=pa.seller_id
         WHERE ${LIVE} AND NOT c.archived AND c.in_stock AND ${VISIBLE_SQL}
         ORDER BY c.id, pa.monthly_bid DESC`);
      rows.sort((a, b) => Number(b.bid) - Number(a.bid) || new Date(a.starts_at) - new Date(b.starts_at));
      res.json(rows.slice(0, 8).map(({ bid, starts_at, ...r }) => r));
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ── Seller ────────────────────────────────────────────────────────────────
  app.get('/api/seller/ads', sellerOnly, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT pa.*, c.name AS product_name, cat.name AS category_name,
                CASE WHEN ${LIVE} THEN (SELECT COUNT(*) + 1 FROM product_ads o WHERE o.status='active' AND o.ends_at > NOW() AND o.monthly_bid > pa.monthly_bid) END AS rank
         FROM product_ads pa JOIN cactus c ON c.id=pa.cactus_id LEFT JOIN categories cat ON cat.id=c.category_id
         WHERE pa.seller_id=$1 ORDER BY pa.created_at DESC`, [req.seller.id]);
      res.json({ ads: rows.map(adJson), minMonthly: adMinMonthly(), upiId: env('UPI_ID') || null, leaderboard: await leaderboard() });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  app.get('/api/seller/ads/leaderboard', sellerOnly, async (req, res) => {
    const categoryId = Number(req.query.categoryId) || null;
    try { res.json(await leaderboard(categoryId)); } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // { cactusId, monthlyBid, months, headline?, paymentRef }
  app.post('/api/seller/ads', sellerOnly, async (req, res) => {
    const cactusId = Number(req.body?.cactusId);
    const monthlyBid = Math.round(Number(req.body?.monthlyBid) * 100) / 100;
    const months = Number(req.body?.months);
    const headline = String(req.body?.headline ?? '').trim().slice(0, 80) || null;
    const paymentRef = String(req.body?.paymentRef ?? '').trim().slice(0, 100);
    const min = adMinMonthly();
    if (!Number.isInteger(cactusId)) return res.status(400).json({ error: 'Choose a product' });
    if (!(monthlyBid >= min)) return res.status(400).json({ error: `The monthly price must be at least ₹${min}.` });
    if (monthlyBid > 100000) return res.status(400).json({ error: 'That monthly price is too high.' });
    if (!Number.isInteger(months) || months < 1 || months > 12) return res.status(400).json({ error: 'Choose 1 to 12 months' });
    if (paymentRef.length < 6) return res.status(400).json({ error: 'Enter the UPI / bank transaction reference (UTR) of your payment' });
    try {
      const { rows: [p] } = await pool.query(
        `SELECT c.id, c.name FROM cactus c WHERE c.id=$1 AND c.seller_id=$2 AND NOT c.archived AND ${VISIBLE_SQL}`, [cactusId, req.seller.id]);
      if (!p) return res.status(400).json({ error: 'You can advertise only your own products that are live in the shop.' });
      const { rows: [dup] } = await pool.query(
        `SELECT 1 FROM product_ads WHERE payment_ref=$1 AND status IN ('pending','active')`, [paymentRef]);
      if (dup) return res.status(409).json({ error: 'This payment reference was already used for another ad.' });
      const { rows: [ad] } = await pool.query(
        `INSERT INTO product_ads (seller_id, cactus_id, monthly_bid, months, amount, headline, payment_ref)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [req.seller.id, cactusId, monthlyBid, months, (monthlyBid * months).toFixed(2), headline, paymentRef]);
      console.log(`📣 Ad request #${ad.id}: ${p.name} — ₹${monthlyBid}/month × ${months} (seller #${req.seller.id})`);
      res.status(201).json(adJson({ ...ad, product_name: p.name }));
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  app.post('/api/seller/ads/:id/cancel', sellerOnly, async (req, res) => {
    try {
      const { rows: [ad] } = await pool.query(
        `UPDATE product_ads SET status='cancelled' WHERE id=$1 AND seller_id=$2 AND status='pending' RETURNING id`,
        [Number(req.params.id), req.seller.id]);
      if (!ad) return res.status(409).json({ error: 'Only ads waiting for approval can be cancelled.' });
      res.json({ cancelled: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  app.get('/api/admin/ads', adminOnly, async (req, res) => {
    const filter = String(req.query.status ?? 'pending');
    const where = {
      pending:  `pa.status='pending'`,
      active:   LIVE,
      expired:  `pa.status='active' AND pa.ends_at <= NOW()`,
      rejected: `pa.status IN ('rejected','cancelled')`,
    }[filter] ?? 'TRUE';
    try {
      const { rows } = await pool.query(
        `SELECT pa.*, c.name AS product_name, cat.name AS category_name, s.shop_name
         FROM product_ads pa JOIN cactus c ON c.id=pa.cactus_id LEFT JOIN categories cat ON cat.id=c.category_id
         JOIN sellers s ON s.id=pa.seller_id
         WHERE ${where} ORDER BY ${filter === 'active' ? 'pa.monthly_bid DESC' : 'pa.created_at DESC'} LIMIT 200`);
      const { rows: [counts] } = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE status='pending')::int AS pending,
                COUNT(*) FILTER (WHERE status='active' AND ends_at > NOW())::int AS active FROM product_ads`);
      res.json({ ads: rows.map(adJson), counts, upiId: env('UPI_ID') || null });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // { action: 'approve' | 'reject', note? }
  app.post('/api/admin/ads/:id/review', adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    const action = String(req.body?.action ?? '');
    const note = String(req.body?.note ?? '').trim().slice(0, 500);
    if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: "action must be 'approve' or 'reject'" });
    if (action === 'reject' && !note) return res.status(400).json({ error: 'Give a reason so the seller knows what to fix.' });
    try {
      const { rows: [ad] } = await pool.query(
        action === 'approve'
          ? `UPDATE product_ads SET status='active', starts_at=NOW(), ends_at=NOW() + make_interval(months => months),
                    paid_at=NOW(), reviewed_by=$2, review_note=NULL
             WHERE id=$1 AND status='pending' RETURNING *`
          : `UPDATE product_ads SET status='rejected', review_note=$3, reviewed_by=$2
             WHERE id=$1 AND status='pending' RETURNING *`,
        action === 'approve' ? [id, req.userId] : [id, req.userId, note]);
      if (!ad) throw httpError(409, 'This ad is not waiting for approval.');
      console.log(`📣 Ad #${id} ${action === 'approve' ? `approved, runs until ${ad.ends_at.toISOString().slice(0, 10)}` : 'rejected'}`);
      res.json(adJson(ad));
    } catch (err) { res.status(err.status ?? 500).json({ error: err.message }); }
  });
}
