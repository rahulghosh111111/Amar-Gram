// sellers.js — other shop owners selling on Amar Gram (marketplace).
//
//  Seller  : apply on /sell → wait for approval → add products (each one is
//            reviewed by an admin) → see orders for their items, mark them
//            packed → see earnings and payouts.
//  Admin   : approve / reject / suspend sellers, approve or reject seller
//            products, pay sellers and record the payment reference.
//  Money   : customers pay Amar Gram. Each sold item stores the seller and the
//            commission; after delivery the seller is owed price − commission.
//
// Product create / edit / delete for sellers goes through the normal
// /api/cactus routes in server.js (see productEditor below).

import { notificationStatus, notifyAdminsNewSeller, notifySellerDecision } from './notify.js';

const env = key => (process.env[key] ?? '').trim();

/** Default commission for new sellers (fraction). SELLER_COMMISSION_RATE=0.10 → 10 %. */
export function defaultCommission() {
  const n = Number(env('SELLER_COMMISSION_RATE'));
  return Number.isFinite(n) && n >= 0 && n < 1 && env('SELLER_COMMISSION_RATE') !== '' ? n : 0.10;
}

/** SQL condition: product `c` may be shown to customers. */
export const VISIBLE_SQL = `(c.review_status = 'approved' AND (c.seller_id IS NULL OR EXISTS (
  SELECT 1 FROM sellers s_vis WHERE s_vis.id = c.seller_id AND s_vis.status = 'approved')))`;

const RE = {
  pan:     /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  gstin:   /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  ifsc:    /^[A-Z]{4}0[A-Z0-9]{6}$/,
  fssai:   /^[0-9]{14}$/,
  pincode: /^[1-9][0-9]{5}$/,
  phone:   /^[6-9][0-9]{9}$/,
  account: /^[0-9]{9,18}$/,
  upi:     /^[\w.-]{2,}@[a-zA-Z][a-zA-Z0-9.-]{1,}$/,
  email:   /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
};
const BUSINESS_TYPES = ['individual', 'proprietorship', 'partnership', 'company', 'farmer_group'];

/** Check and clean the application form. Returns { data } or { error }. */
function readApplication(b = {}) {
  const s = (k, max = 200) => String(b[k] ?? '').trim().slice(0, max);
  const up = k => s(k, 30).toUpperCase().replace(/\s+/g, '');
  const d = {
    shop_name: s('shopName', 120), shop_description: s('shopDescription', 1000) || null,
    business_type: s('businessType', 30) || 'individual', categories_note: s('categoriesNote', 500) || null,
    sells_food: b.sellsFood !== false,
    owner_name: s('ownerName', 120), phone: s('phone', 20).replace(/^\+?91[\s-]?/, '').replace(/[\s-]/g, ''),
    email: s('email', 255).toLowerCase(),
    address_line1: s('addressLine1', 300), address_line2: s('addressLine2', 300) || null,
    city: s('city', 100), state: s('state', 100), pincode: s('pincode', 10),
    pan: up('pan'), gstin: up('gstin') || null, fssai_number: s('fssaiNumber', 20).replace(/\s+/g, '') || null,
    bank_account_name: s('bankAccountName', 120), bank_account_number: s('bankAccountNumber', 30).replace(/\s+/g, ''),
    bank_ifsc: up('bankIfsc'), upi_id: s('upiId', 100) || null,
  };
  const problems = [];
  if (d.shop_name.length < 3)               problems.push('Shop name (at least 3 letters)');
  if (!BUSINESS_TYPES.includes(d.business_type)) problems.push('Business type');
  if (d.owner_name.length < 3)              problems.push("Owner's full name");
  if (!RE.phone.test(d.phone))              problems.push('Mobile number (10 digits)');
  if (!RE.email.test(d.email))              problems.push('Email');
  if (d.address_line1.length < 5)           problems.push('Shop address');
  if (!d.city)                              problems.push('City');
  if (!d.state)                             problems.push('State');
  if (!RE.pincode.test(d.pincode))          problems.push('PIN code (6 digits)');
  if (!RE.pan.test(d.pan))                  problems.push('PAN (e.g. ABCDE1234F)');
  if (d.gstin && !RE.gstin.test(d.gstin))   problems.push('GSTIN (15 characters, e.g. 19ABCDE1234F1Z5)');
  if (d.gstin && RE.pan.test(d.pan) && d.gstin.slice(2, 12) !== d.pan) problems.push('GSTIN does not match the PAN');
  if (d.sells_food && !d.fssai_number)      problems.push('FSSAI licence / registration number (needed to sell food)');
  if (d.fssai_number && !RE.fssai.test(d.fssai_number)) problems.push('FSSAI number (14 digits)');
  if (d.bank_account_name.length < 3)       problems.push('Bank account holder name');
  if (!RE.account.test(d.bank_account_number)) problems.push('Bank account number (9–18 digits)');
  if (!RE.ifsc.test(d.bank_ifsc))           problems.push('IFSC code (e.g. SBIN0001234)');
  if (d.upi_id && !RE.upi.test(d.upi_id))   problems.push('UPI ID (e.g. name@okaxis)');
  if (b.acceptTerms !== true)               problems.push('Accept the seller terms');
  if (problems.length) return { error: `Please check: ${problems.join(', ')}.` };
  return { data: d };
}

const mask = n => (n ? `•••• ${String(n).slice(-4)}` : null);

/** The seller row as the seller (or an admin) sees it. Bank number masked unless full=true. */
function sellerJson(r, full = false) {
  if (!r) return null;
  return {
    id: r.id, status: r.status, statusNote: r.status_note,
    shopName: r.shop_name, shopDescription: r.shop_description, businessType: r.business_type,
    categoriesNote: r.categories_note, sellsFood: r.sells_food,
    ownerName: r.owner_name, phone: r.phone, email: r.email,
    addressLine1: r.address_line1, addressLine2: r.address_line2, city: r.city, state: r.state, pincode: r.pincode,
    pan: full ? r.pan : mask(r.pan), gstin: r.gstin, fssaiNumber: r.fssai_number,
    bankAccountName: r.bank_account_name,
    bankAccountNumber: full ? r.bank_account_number : mask(r.bank_account_number),
    bankIfsc: r.bank_ifsc, upiId: r.upi_id,
    commissionRate: Number(r.commission_rate),
    createdAt: r.created_at, approvedAt: r.approved_at, updatedAt: r.updated_at,
    ...(r.username !== undefined ? { username: r.username, accountEmail: r.account_email } : {}),
    ...(r.product_count !== undefined ? { productCount: r.product_count, pendingProducts: r.pending_products } : {}),
  };
}

export function registerSellerRoutes(app, { pool, authenticate, adminOnly, httpError, formatOrderNumber, webUrl }) {
  const sellerOf = async userId =>
    (await pool.query('SELECT * FROM sellers WHERE user_id::text=$1', [userId])).rows[0] ?? null;

  /** Middleware: the signed-in user is an APPROVED seller → req.seller */
  async function approvedSeller(req, res, next) {
    try {
      const s = await sellerOf(req.userId);
      if (!s) return res.status(403).json({ error: 'You are not a seller yet. Apply on the Sell on Amar Gram page.' });
      if (s.status !== 'approved') return res.status(403).json({ error: `Your seller account is ${s.status}.` });
      req.seller = s;
      next();
    } catch (err) { res.status(500).json({ error: err.message }); }
  }
  const sellerOnly = [authenticate, approvedSeller];

  async function adminEmails() {
    const fromEnv = env('ADMIN_NOTIFY_EMAIL').split(/[,;\s]+/).filter(e => RE.email.test(e));
    if (fromEnv.length) return fromEnv;
    const { rows } = await pool.query(`SELECT email FROM users WHERE role='admin'`);
    return rows.map(r => r.email).filter(e => RE.email.test(e));
  }

  // ── Seller: my application / account ───────────────────────────────────────
  app.get('/api/seller/me', authenticate, async (req, res) => {
    try {
      const s = await sellerOf(req.userId);
      res.json({ seller: sellerJson(s), defaultCommissionRate: defaultCommission() });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Apply, or send a corrected application again (while pending or rejected)
  app.post('/api/seller/apply', authenticate, async (req, res) => {
    const { data, error } = readApplication(req.body);
    if (error) return res.status(400).json({ error });
    try {
      const existing = await sellerOf(req.userId);
      if (existing && ['approved', 'suspended'].includes(existing.status))
        return res.status(409).json({ error: 'You already have a seller account. Update your details from the Seller Dashboard.' });
      const cols = Object.keys(data);
      let row;
      if (existing) {
        const set = cols.map((c, i) => `${c}=$${i + 2}`).join(', ');
        ({ rows: [row] } = await pool.query(
          `UPDATE sellers SET ${set}, status='pending', status_note=NULL, terms_accepted_at=NOW(), updated_at=NOW()
           WHERE id=$1 RETURNING *`, [existing.id, ...cols.map(c => data[c])]));
      } else {
        ({ rows: [row] } = await pool.query(
          `INSERT INTO sellers (user_id, ${cols.join(', ')}, commission_rate, terms_accepted_at)
           VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}, $${cols.length + 2}, NOW()) RETURNING *`,
          [req.userId, ...cols.map(c => data[c]), defaultCommission()]));
      }
      console.log(`🏪 Seller application ${existing ? 're-sent' : 'received'}: ${row.shop_name} (#${row.id})`);
      res.status(existing ? 200 : 201).json({ seller: sellerJson(row) });
      if (notificationStatus().email)
        notifyAdminsNewSeller(await adminEmails(), row, `${webUrl}/admin#sellers`).catch(err => console.warn('Seller email:', err.message));
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Approved seller: update shop / bank details (status stays as it is)
  app.put('/api/seller/me', sellerOnly, async (req, res) => {
    const body = { ...req.body, acceptTerms: true };
    // A masked number means "unchanged"
    if (!body.bankAccountNumber || String(body.bankAccountNumber).includes('•')) body.bankAccountNumber = req.seller.bank_account_number;
    if (!body.pan || String(body.pan).includes('•')) body.pan = req.seller.pan;
    const { data, error } = readApplication(body);
    if (error) return res.status(400).json({ error });
    try {
      const cols = Object.keys(data);
      const { rows: [row] } = await pool.query(
        `UPDATE sellers SET ${cols.map((c, i) => `${c}=$${i + 2}`).join(', ')}, updated_at=NOW() WHERE id=$1 RETURNING *`,
        [req.seller.id, ...cols.map(c => data[c])]);
      res.json({ seller: sellerJson(row) });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ── Seller: my products (all review states) ───────────────────────────────
  app.get('/api/seller/products', sellerOnly, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.name, c.name_bn AS "nameBn", c.description, c.base_price::float AS "basePrice",
                c.category_id AS "categoryId", cat.name AS "categoryName",
                c.pack_size AS "packSize", c.stock_qty AS "stockQty", c.sku, c.in_stock AS "inStock",
                to_char(c.mfd_date, 'YYYY-MM-DD') AS "mfdDate", to_char(c.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
                c.review_status AS "reviewStatus", c.review_note AS "reviewNote", c.archived,
                (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl"
         FROM cactus c LEFT JOIN categories cat ON cat.id=c.category_id
         WHERE c.seller_id=$1 AND NOT c.archived ORDER BY c.updated_at DESC`, [req.seller.id]);
      res.json(rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ── Seller: orders that contain my products ───────────────────────────────
  // Amar Gram delivers, so the seller sees what to pack, not the customer's address.
  app.get('/api/seller/orders', sellerOnly, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT oi.id, oi.order_id AS "orderId", o.created_at AS "orderedAt", o.status, o.payment_status AS "paymentStatus",
                c.name, c.pack_size AS "packSize", oi.quantity, oi.unit_price::float AS "unitPrice",
                COALESCE(oi.commission_amount, 0)::float AS commission, oi.seller_ready_at AS "readyAt",
                oi.payout_id AS "payoutId"
         FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN cactus c ON c.id=oi.cactus_id
         WHERE oi.seller_id=$1 AND o.payment_status NOT IN ('awaiting_payment', 'cancelled')
         ORDER BY o.created_at DESC LIMIT 300`, [req.seller.id]);
      res.json(rows.map(r => ({ ...r, orderNumber: formatOrderNumber(r.orderId),
        earning: Math.round((r.unitPrice * r.quantity - r.commission) * 100) / 100 })));
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  app.post('/api/seller/order-items/:id/ready', sellerOnly, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid item' });
    try {
      const { rows: [it] } = await pool.query(
        `UPDATE order_items oi SET seller_ready_at = CASE WHEN $3 THEN NOW() ELSE NULL END
         FROM orders o WHERE oi.id=$1 AND oi.seller_id=$2 AND o.id=oi.order_id AND o.status <> 'cancelled'
         RETURNING oi.id, oi.seller_ready_at AS "readyAt"`, [id, req.seller.id, req.body?.ready !== false]);
      if (!it) return res.status(404).json({ error: 'Item not found, or the order was cancelled' });
      res.json(it);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ── Seller: earnings ──────────────────────────────────────────────────────
  // Due = delivered + paid orders not yet paid out. Pending = paid but not delivered yet.
  const EARN_SQL = `(oi.unit_price * oi.quantity - COALESCE(oi.commission_amount, 0))`;
  app.get('/api/seller/earnings', sellerOnly, async (req, res) => {
    try {
      const { rows: [sum] } = await pool.query(
        `SELECT
           COALESCE(SUM(oi.unit_price*oi.quantity) FILTER (WHERE o.payment_status='paid' AND o.status <> 'cancelled'), 0)::float AS "totalSales",
           COALESCE(SUM(oi.commission_amount)      FILTER (WHERE o.payment_status='paid' AND o.status <> 'cancelled'), 0)::float AS "totalCommission",
           COALESCE(SUM(${EARN_SQL}) FILTER (WHERE o.payment_status='paid' AND o.status='delivered' AND oi.payout_id IS NULL), 0)::float AS "due",
           COALESCE(SUM(${EARN_SQL}) FILTER (WHERE o.payment_status='paid' AND o.status NOT IN ('delivered','cancelled')), 0)::float AS "pending",
           COALESCE(SUM(${EARN_SQL}) FILTER (WHERE oi.payout_id IS NOT NULL), 0)::float AS "paidOut"
         FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.seller_id=$1`, [req.seller.id]);
      const { rows: payouts } = await pool.query(
        `SELECT id, amount::float, reference, note, created_at AS "paidAt" FROM seller_payouts WHERE seller_id=$1 ORDER BY created_at DESC`,
        [req.seller.id]);
      res.json({ ...sum, commissionRate: Number(req.seller.commission_rate), payouts });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ══════════════════════════════════════════════════════════════════════════
  //  ADMIN
  // ══════════════════════════════════════════════════════════════════════════
  app.get('/api/admin/sellers', adminOnly, async (req, res) => {
    const status = String(req.query.status ?? '');
    try {
      const { rows } = await pool.query(
        `SELECT s.*, u.username, u.email AS account_email,
                (SELECT COUNT(*)::int FROM cactus c WHERE c.seller_id=s.id AND NOT c.archived) AS product_count,
                (SELECT COUNT(*)::int FROM cactus c WHERE c.seller_id=s.id AND c.review_status='pending' AND NOT c.archived) AS pending_products
         FROM sellers s JOIN users u ON u.id=s.user_id
         ${['pending', 'approved', 'rejected', 'suspended'].includes(status) ? 'WHERE s.status=$1' : ''}
         ORDER BY (s.status='pending') DESC, s.updated_at DESC`,
        ['pending', 'approved', 'rejected', 'suspended'].includes(status) ? [status] : []);
      const { rows: counts } = await pool.query('SELECT status, COUNT(*)::int AS n FROM sellers GROUP BY status');
      res.json({ sellers: rows.map(r => sellerJson(r, true)), counts: Object.fromEntries(counts.map(c => [c.status, c.n])) });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // { status: 'approved' | 'rejected' | 'suspended', note?, commissionRate? }
  app.post('/api/admin/sellers/:id/status', adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? '');
    const note = String(req.body?.note ?? '').trim().slice(0, 500);
    const rate = req.body?.commissionRate;
    if (!Number.isInteger(id) || !['approved', 'rejected', 'suspended'].includes(status))
      return res.status(400).json({ error: "status must be 'approved', 'rejected' or 'suspended'" });
    if (status !== 'approved' && !note) return res.status(400).json({ error: 'Give a reason so the seller knows what to fix.' });
    if (rate !== undefined && rate !== null && rate !== '' && !(Number(rate) >= 0 && Number(rate) < 1))
      return res.status(400).json({ error: 'Commission must be between 0 and 0.99 (e.g. 0.10 for 10 %).' });
    try {
      const { rows: [s] } = await pool.query(
        `UPDATE sellers SET status=$2::text, status_note=$3,
                commission_rate = COALESCE($4::numeric, commission_rate),
                approved_at = CASE WHEN $2::text='approved' THEN COALESCE(approved_at, NOW()) ELSE approved_at END,
                approved_by = CASE WHEN $2::text='approved' THEN $5::uuid ELSE approved_by END,
                updated_at=NOW()
         WHERE id=$1 RETURNING *`,
        [id, status, status === 'approved' ? null : note, rate === undefined || rate === '' ? null : Number(rate), req.userId]);
      if (!s) return res.status(404).json({ error: 'Seller not found' });
      console.log(`🏪 Seller #${id} ${s.shop_name} → ${status}`);
      res.json({ seller: sellerJson(s, true) });
      if (notificationStatus().email)
        notifySellerDecision(s, status, note, `${webUrl}/${status === 'approved' ? 'seller' : 'sell'}`).catch(err => console.warn('Seller email:', err.message));
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Seller products waiting for review
  app.get('/api/admin/product-reviews', adminOnly, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.name, c.name_bn AS "nameBn", c.description, c.base_price::float AS "basePrice",
                cat.name AS "categoryName", c.pack_size AS "packSize", c.stock_qty AS "stockQty", c.sku,
                to_char(c.mfd_date, 'YYYY-MM-DD') AS "mfdDate", to_char(c.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
                c.updated_at AS "updatedAt", s.id AS "sellerId", s.shop_name AS "shopName", s.fssai_number AS "fssaiNumber",
                (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl"
         FROM cactus c JOIN sellers s ON s.id=c.seller_id LEFT JOIN categories cat ON cat.id=c.category_id
         WHERE c.review_status='pending' AND NOT c.archived ORDER BY c.updated_at ASC`);
      res.json(rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // { action: 'approve' | 'reject', note? }
  app.post('/api/admin/products/:id/review', adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    const action = String(req.body?.action ?? '');
    const note = String(req.body?.note ?? '').trim().slice(0, 500);
    if (!Number.isInteger(id) || !['approve', 'reject'].includes(action)) return res.status(400).json({ error: "action must be 'approve' or 'reject'" });
    if (action === 'reject' && !note) return res.status(400).json({ error: 'Give a reason so the seller knows what to fix.' });
    try {
      const { rows: [p] } = await pool.query(
        `UPDATE cactus SET review_status=$2, review_note=$3, updated_at=NOW() WHERE id=$1 AND seller_id IS NOT NULL RETURNING id, name`,
        [id, action === 'approve' ? 'approved' : 'rejected', action === 'approve' ? null : note]);
      if (!p) return res.status(404).json({ error: 'Seller product not found' });
      res.json({ id: p.id, reviewStatus: action === 'approve' ? 'approved' : 'rejected' });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // What each seller is owed (delivered + paid orders not paid out yet)
  app.get('/api/admin/payouts', adminOnly, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT s.id AS "sellerId", s.shop_name AS "shopName", s.owner_name AS "ownerName",
                s.bank_account_name AS "bankAccountName", s.bank_account_number AS "bankAccountNumber",
                s.bank_ifsc AS "bankIfsc", s.upi_id AS "upiId",
                COUNT(oi.id)::int AS items, COALESCE(SUM(${EARN_SQL}), 0)::float AS due,
                COALESCE(SUM(oi.commission_amount), 0)::float AS commission
         FROM sellers s
         JOIN order_items oi ON oi.seller_id=s.id AND oi.payout_id IS NULL
         JOIN orders o ON o.id=oi.order_id AND o.payment_status='paid' AND o.status='delivered'
         GROUP BY s.id ORDER BY due DESC`);
      const { rows: history } = await pool.query(
        `SELECT p.id, p.amount::float, p.reference, p.note, p.created_at AS "paidAt", s.shop_name AS "shopName"
         FROM seller_payouts p JOIN sellers s ON s.id=p.seller_id ORDER BY p.created_at DESC LIMIT 50`);
      res.json({ due: rows, history });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Record that a seller was paid everything currently due: { sellerId, reference, note? }
  app.post('/api/admin/payouts', adminOnly, async (req, res) => {
    const sellerId = Number(req.body?.sellerId);
    const reference = String(req.body?.reference ?? '').trim().slice(0, 100);
    const note = String(req.body?.note ?? '').trim().slice(0, 500) || null;
    if (!Number.isInteger(sellerId) || !reference)
      return res.status(400).json({ error: 'sellerId and the payment reference (UTR / UPI ref) are required' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: items } = await client.query(
        `SELECT oi.id, ${EARN_SQL}::numeric AS earn FROM order_items oi JOIN orders o ON o.id=oi.order_id
         WHERE oi.seller_id=$1 AND oi.payout_id IS NULL AND o.payment_status='paid' AND o.status='delivered'
         FOR UPDATE OF oi`, [sellerId]);
      if (!items.length) throw httpError(409, 'Nothing is due to this seller right now.');
      const amount = items.reduce((t, i) => t + Number(i.earn), 0);
      const { rows: [p] } = await client.query(
        `INSERT INTO seller_payouts (seller_id, amount, reference, note, paid_by) VALUES ($1,$2,$3,$4,$5) RETURNING id, amount::float`,
        [sellerId, amount.toFixed(2), reference, note, req.userId]);
      await client.query('UPDATE order_items SET payout_id=$1 WHERE id = ANY($2::int[])', [p.id, items.map(i => i.id)]);
      await client.query('COMMIT');
      console.log(`💸 Payout #${p.id} to seller #${sellerId}: ₹${p.amount} (${items.length} items, ref ${reference})`);
      res.status(201).json({ payoutId: p.id, amount: p.amount, items: items.length });
    } catch (err) {
      await client.query('ROLLBACK');
      res.status(err.status ?? 500).json({ error: err.message });
    } finally {
      client.release();
    }
  });

  // ── Used by the product routes in server.js ───────────────────────────────
  /**
   * Who may create / edit / delete products: admins (any product) and approved
   * sellers (only their own). Sets req.isAdmin and req.seller.
   */
  async function productEditor(req, res, next) {
    try {
      const { rows: [u] } = await pool.query('SELECT role FROM users WHERE id::text=$1', [req.userId]);
      if (u?.role === 'admin') { req.isAdmin = true; return next(); }
      const s = await sellerOf(req.userId);
      if (s?.status === 'approved') { req.seller = s; return next(); }
      return res.status(403).json({ error: s ? `Your seller account is ${s.status}.` : 'Admin or approved seller access required' });
    } catch (err) { res.status(500).json({ error: err.message }); }
  }

  /** Seller fields for /api/auth/me */
  async function sellerSummary(userId) {
    const { rows: [s] } = await pool.query('SELECT status FROM sellers WHERE user_id::text=$1', [userId]);
    return s?.status ?? null;
  }

  return { productEditor: [authenticate, productEditor], sellerSummary };
}
