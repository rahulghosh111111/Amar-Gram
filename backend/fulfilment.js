// fulfilment.js — what happens after an order is placed.
//
//  • Order tracking for the customer (6-stage timeline, delivery date,
//    delivery person's name and phone, WhatsApp help link)
//  • Admin: list of all orders with counts, change stage / delivery date /
//    delivery person; manage the delivery staff list
//  • Delivery staff: list of their orders and a "Mark as Delivered" button
//  • 40 km delivery check used by checkout
//  • New-order email to the shop owner
// Every change is pushed live (live.js) to the customer, admins and the
// delivery person.

import { checkDelivery, deliverySettings } from './geo.js';
import { returnStock } from './stock.js';
import { addLiveClient, publishOrderChange } from './live.js';
import { notifyAdminsNewOrder, notifyAdminsOrderCancelled, notifyDeliveryAssigned } from './notify.js';

const env = key => (process.env[key] ?? '').trim();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s-]{10,16}$/;
const DATE_RE  = /^\d{4}-\d{2}-\d{2}$/;
const SHOP_TZ  = /^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/.test(env('SHOP_TIMEZONE')) ? env('SHOP_TIMEZONE') : 'Asia/Kolkata';   // used in SQL, so only plain names

// orders.status → how far along the timeline the order is
const RANK = { pending: 0, payment_failed: 0, confirmed: 1, quality_check: 2, packed: 3, out_for_delivery: 4, ready_for_pickup: 4, delivered: 5 };
export const ADMIN_STATUSES = ['confirmed', 'quality_check', 'packed', 'out_for_delivery', 'ready_for_pickup', 'delivered'];
// The customer may cancel until the order leaves the shop (Out for Delivery / Ready for Pickup).
// All products are non-refundable, so cancelling a paid order does not refund it.
export const CANCELLABLE = ['pending', 'confirmed', 'quality_check', 'packed'];
export const cancellableSql = `o.status IN (${CANCELLABLE.map(s => `'${s}'`).join(',')}) AND o.payment_status <> 'rejected'`;

export function whatsappNumber() {
  const digits = env('WHATSAPP_NUMBER').replace(/\D/g, '');
  if (!digits) return null;
  return digits.length === 10 ? `91${digits}` : digits;   // a bare Indian mobile number gets +91
}

export function whatsappUrl(orderNumber) {
  const n = whatsappNumber();
  if (!n) return null;
  const text = `Hello Amar Gram 🧺, I need help with my order. Order ID: ${orderNumber}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

function buildStages(status, history) {
  const rank = RANK[status] ?? 0;
  const latest = keys => history.filter(h => keys.includes(h.stage)).map(h => h.at).sort().at(-1) ?? null;
  const last4 = history.filter(h => h.stage === 'out_for_delivery' || h.stage === 'ready_for_pickup').at(-1)?.stage;
  const pickup = status === 'ready_for_pickup' || (rank > 4 && last4 === 'ready_for_pickup');
  const list = [
    { key: 'confirmed',     rank: 1, label: 'Order Confirmed',       hint: 'We have your order and your payment.' },
    { key: 'quality_check', rank: 2, label: 'Quality & Date Check',  hint: 'We check every item and its expiry date.' },
    { key: 'packed',        rank: 3, label: 'Safely Packed',         hint: 'Packed carefully so your groceries arrive fresh.' },
    pickup
      ? { key: 'ready_for_pickup', rank: 4, label: 'Ready for Pickup', hint: 'Your order is ready to collect at the shop.' }
      : { key: 'out_for_delivery', rank: 4, label: rank >= 4 ? 'Out for Delivery' : 'Out for Delivery (or Ready for Pickup)', hint: 'On the way to you.' },
    { key: 'delivered',     rank: 5, label: 'Delivered',             hint: 'Delivered. Enjoy your groceries!' },
    { key: 'care_tips',     rank: 6, label: 'Storage Tips',          hint: 'How to store your groceries so they stay fresh.' },
  ];
  const reached = s => (s.key === 'care_tips' ? rank >= 5 : rank >= s.rank);
  const current = [...list].reverse().find(reached)?.key ?? null;
  return list.map(s => ({
    key: s.key, label: s.label, hint: s.hint,
    done: reached(s), current: s.key === current,
    // A time only for stages reached now (an order can be moved back a stage)
    at: !reached(s) ? null
      : s.key === 'care_tips' ? latest(['delivered'])
      : s.rank === 4 ? latest(['out_for_delivery', 'ready_for_pickup'])
      : latest([s.key]),
  }));
}

export function registerFulfilmentRoutes(app, { pool, authenticate, adminOnly, getRole, formatOrderNumber, httpError, webUrl }) {

  // ── Shared helpers ─────────────────────────────────────────────────────────
  async function recordStage(db, orderId, stage, actor) {
    await db.query('INSERT INTO order_tracking (order_id, stage, actor) VALUES ($1,$2,$3)', [orderId, stage, actor]);
  }

  async function itemsFor(orderIds) {
    if (!orderIds.length) return {};
    const { rows } = await pool.query(
      `SELECT oi.order_id AS "orderId", oi.cactus_id AS "cactusId", c.name, oi.quantity, oi.unit_price::float AS "unitPrice",
              cat.name AS "categoryName",
              (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "thumbnailUrl"
       FROM order_items oi JOIN cactus c ON c.id=oi.cactus_id LEFT JOIN categories cat ON cat.id=c.category_id
       WHERE oi.order_id = ANY($1::int[]) ORDER BY oi.id`, [orderIds]);
    const map = {};
    for (const { orderId, ...item } of rows) (map[orderId] ??= []).push(item);
    return map;
  }

  /** Push "this order changed" to its customer, all admins and its delivery person. */
  async function broadcast(orderId, extraEmails = []) {
    try {
      const { rows: [o] } = await pool.query(
        `SELECT o.user_id, o.status, dp.email AS dp_email FROM orders o
         LEFT JOIN delivery_people dp ON dp.id=o.delivery_person_id WHERE o.id=$1`, [orderId]);
      if (!o) return;
      publishOrderChange({ orderId, userId: o.user_id, deliveryEmail: o.dp_email, status: o.status });
      for (const email of extraEmails) if (email && email !== o.dp_email) publishOrderChange({ orderId, deliveryEmail: email, status: o.status });
    } catch (err) {
      console.warn('⚠️  Live update failed:', err.message);
    }
  }

  async function adminRecipients() {
    const fromEnv = env('ADMIN_NOTIFY_EMAIL').split(/[,;\s]+/).filter(e => EMAIL_RE.test(e));
    if (fromEnv.length) return fromEnv;
    const { rows } = await pool.query(`SELECT email FROM users WHERE role='admin'`);
    return rows.map(r => r.email).filter(e => EMAIL_RE.test(e));
  }

  /** Email the shop owner about a new order and update open admin pages. Best-effort. */
  async function announceNewOrder(orderId) {
    try {
      const { rows: [o] } = await pool.query('SELECT * FROM orders WHERE id=$1', [orderId]);
      if (!o) return;
      await broadcast(orderId);
      const items = (await itemsFor([orderId]))[orderId] ?? [];
      await notifyAdminsNewOrder(await adminRecipients(), o, items, `${webUrl}/admin#orders`);
    } catch (err) {
      console.warn('⚠️  New-order email failed:', err.message);
    }
  }

  /** Call when an order's payment is confirmed (Razorpay or admin approval). */
  async function orderConfirmed(orderId, { announce }) {
    try {
      const { rows } = await pool.query(`SELECT 1 FROM order_tracking WHERE order_id=$1 AND stage='confirmed'`, [orderId]);
      if (!rows.length) await recordStage(pool, orderId, 'confirmed', 'system');
    } catch (err) {
      console.warn('⚠️  Could not record the confirmed stage:', err.message);
    }
    if (announce) await announceNewOrder(orderId);
    else await broadcast(orderId);
  }

  // ════════════════════════════════════════════════════════════
  //  LIVE UPDATES  (Server-Sent Events)
  // ════════════════════════════════════════════════════════════
  app.get('/api/events', authenticate, async (req, res) => {
    try {
      const { rows: [u] } = await pool.query('SELECT role, email, email_verified FROM users WHERE id=$1', [req.userId]);
      if (!u) return res.status(401).json({ error: 'Not authenticated' });
      addLiveClient(req, res, {
        userId: req.userId,
        isAdmin: u.role === 'admin',
        email: u.email_verified ? u.email.toLowerCase() : null,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ════════════════════════════════════════════════════════════
  //  DELIVERY AREA CHECK  (checkout)
  // ════════════════════════════════════════════════════════════
  app.post('/api/delivery/check', authenticate, async (req, res) => {
    const result = await checkDelivery({ address: req.body?.address ?? {}, location: req.body?.location });
    const { point, ...publicPart } = result;
    res.json({ ...publicPart, located: Boolean(point) });
  });

  // ════════════════════════════════════════════════════════════
  //  CUSTOMER — ORDER TRACKING  (only the customer who ordered)
  // ════════════════════════════════════════════════════════════
  app.get('/api/orders/:id/tracking', authenticate, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid order id' });
    try {
      const { rows: [o] } = await pool.query(
        `SELECT o.*, to_char(o.estimated_delivery, 'YYYY-MM-DD') AS est, dp.name AS dp_name, dp.phone AS dp_phone
         FROM orders o LEFT JOIN delivery_people dp ON dp.id=o.delivery_person_id WHERE o.id=$1`, [id]);
      if (!o || o.user_id !== req.userId) return res.status(404).json({ error: 'Order not found' });

      const { rows: history } = await pool.query(
        `SELECT stage, created_at AS at FROM order_tracking WHERE order_id=$1 ORDER BY created_at, id`, [id]);
      const items = (await itemsFor([id]))[id] ?? [];
      const orderNumber = formatOrderNumber(o.id);
      res.json({
        id: o.id, orderNumber,
        status: o.status, paymentStatus: o.payment_status, paymentMethod: o.payment_method,
        rejectionNote: o.rejection_note,
        total: parseFloat(o.total), createdAt: o.created_at,
        estimatedDelivery: o.est, deliveredAt: o.delivered_at,
        // Name and phone only: the delivery person's email stays private
        deliveryPerson: o.dp_name ? { name: o.dp_name, phone: o.dp_phone } : null,
        address: {
          name: `${o.first_name} ${o.last_name}`, line1: o.address_line1, line2: o.address_line2,
          city: o.city, state: o.state, zip: o.zip, phone: o.phone,
        },
        items,
        stages: buildStages(o.status, history.map(h => ({ stage: h.stage, at: new Date(h.at).toISOString() }))),
        whatsappUrl: whatsappUrl(orderNumber),
        cancellable: CANCELLABLE.includes(o.status) && o.payment_status !== 'rejected',
        cancelledAt: o.status === 'cancelled' ? (history.filter(h => h.stage === 'cancelled').at(-1)?.at ?? o.updated_at) : null,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ════════════════════════════════════════════════════════════
  //  CUSTOMER — CANCEL AN ORDER  (until it is out for delivery)
  // ════════════════════════════════════════════════════════════
  app.post('/api/orders/:id/cancel', authenticate, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid order id' });
    const client = await pool.connect();
    let order;
    try {
      await client.query('BEGIN');
      const { rows: [o] } = await client.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [id]);
      if (!o || o.user_id !== req.userId) throw httpError(404, 'Order not found');
      if (o.status === 'cancelled') throw httpError(409, 'This order is already cancelled.');
      if (!CANCELLABLE.includes(o.status) || o.payment_status === 'rejected')
        throw httpError(409, o.status === 'delivered' ? 'This order has already been delivered.'
          : 'This order has already left the shop, so it can no longer be cancelled. Please contact us on WhatsApp.');
      // An unpaid Razorpay order can no longer be paid; any payment already made stays with the shop (non-refundable)
      const { rows: [updated] } = await client.query(
        `UPDATE orders SET status='cancelled', updated_at=NOW(),
                payment_status = CASE WHEN payment_status='awaiting_payment' THEN 'cancelled' ELSE payment_status END
         WHERE id=$1 RETURNING *`, [id]);
      await recordStage(client, id, 'cancelled', 'customer');
      await returnStock(client, id);
      await client.query('COMMIT');
      order = updated;
    } catch (err) {
      await client.query('ROLLBACK');
      return res.status(err.status ?? 500).json({ error: err.message });
    } finally {
      client.release();
    }

    console.log(`✖️  Order ${formatOrderNumber(id)} cancelled by the customer (payment: ${order.payment_status})`);
    res.json({ cancelled: true, orderId: id, orderNumber: formatOrderNumber(id), paymentStatus: order.payment_status });
    await broadcast(id);
    try {
      const items = (await itemsFor([id]))[id] ?? [];
      await notifyAdminsOrderCancelled(await adminRecipients(), order, items, `${webUrl}/admin#orders`);
    } catch (err) {
      console.warn('⚠️  Cancellation email failed:', err.message);
    }
  });

  // ════════════════════════════════════════════════════════════
  //  ADMIN — ORDERS
  // ════════════════════════════════════════════════════════════
  const ADMIN_ORDER_SELECT = `
    SELECT o.id, o.user_id AS "userId", COALESCE(u.username, '') AS username,
           o.status, o.payment_status AS "paymentStatus", o.payment_method AS "paymentMethod",
           o.transaction_id AS "transactionId", o.total::float AS total, o.created_at AS "createdAt",
           to_char(o.estimated_delivery, 'YYYY-MM-DD') AS "estimatedDelivery", o.delivered_at AS "deliveredAt",
           o.distance_km::float AS "distanceKm",
           o.first_name AS "firstName", o.last_name AS "lastName", o.email, o.phone,
           o.address_line1 AS "line1", o.address_line2 AS "line2", o.city, o.state, o.zip,
           CASE WHEN dp.id IS NULL THEN NULL
                ELSE json_build_object('id', dp.id, 'name', dp.name, 'email', dp.email, 'phone', dp.phone) END AS "deliveryPerson"
    FROM orders o
    LEFT JOIN users u            ON u.id::text = o.user_id
    LEFT JOIN delivery_people dp ON dp.id = o.delivery_person_id`;

  const VIEWS = {
    all:       'TRUE',
    today:     `o.created_at >= (date_trunc('day', NOW() AT TIME ZONE '${SHOP_TZ}') AT TIME ZONE '${SHOP_TZ}')`,
    verify:    `o.payment_status = 'pending_verification' AND o.status <> 'cancelled'`,
    unpaid:    `o.payment_status = 'awaiting_payment' AND o.status <> 'cancelled'`,
    to_ship:   `o.payment_status = 'paid' AND o.status NOT IN ('delivered', 'cancelled')`,
    delivered: `o.status = 'delivered'`,
    cancelled: `o.status = 'cancelled'`,
  };

  async function adminOrder(id) {
    const { rows: [o] } = await pool.query(`${ADMIN_ORDER_SELECT} WHERE o.id=$1`, [id]);
    if (!o) return null;
    return { ...o, orderNumber: formatOrderNumber(o.id), items: (await itemsFor([id]))[id] ?? [] };
  }

  app.get('/api/admin/orders', adminOnly, async (req, res) => {
    const view   = VIEWS[req.query.view] ? String(req.query.view) : 'all';
    const page   = Math.max(1, parseInt(req.query.page) || 1);
    const limit  = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
    const search = String(req.query.search ?? '').trim().slice(0, 100);
    try {
      const params = [];
      let where = VIEWS[view];
      if (search) {
        const digits = search.replace(/^(AG|PN)-?/i, '').replace(/^0+/, '');
        params.push(`%${search}%`);
        const like = `$${params.length}`;
        let idMatch = '';
        if (/^\d{1,9}$/.test(digits)) { params.push(Number(digits)); idMatch = ` OR o.id = $${params.length}`; }
        where += ` AND (o.first_name || ' ' || o.last_name ILIKE ${like} OR o.email ILIKE ${like} OR COALESCE(o.phone,'') ILIKE ${like} OR o.city ILIKE ${like}${idMatch})`;
      }
      const [counts, total, list] = await Promise.all([
        pool.query(`SELECT ${Object.entries(VIEWS).map(([k, w]) => `COUNT(*) FILTER (WHERE ${w})::int AS "${k}"`).join(', ')} FROM orders o`),
        pool.query(`SELECT COUNT(*)::int AS n FROM orders o WHERE ${where}`, params),
        pool.query(`${ADMIN_ORDER_SELECT} WHERE ${where} ORDER BY o.created_at DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`, params),
      ]);
      const items = await itemsFor(list.rows.map(o => o.id));
      res.json({
        counts: counts.rows[0],
        view, page, pageSize: limit, totalCount: total.rows[0].n,
        totalPages: Math.max(1, Math.ceil(total.rows[0].n / limit)),
        orders: list.rows.map(o => ({ ...o, orderNumber: formatOrderNumber(o.id), items: items[o.id] ?? [] })),
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Change an order's stage, delivery date and/or delivery person
  app.patch('/api/admin/orders/:id', adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid order id' });
    const body = req.body ?? {};
    const wantsStatus = body.status !== undefined;
    const wantsDate   = body.estimatedDelivery !== undefined;
    const wantsPerson = body.deliveryPersonId !== undefined;
    if (!wantsStatus && !wantsDate && !wantsPerson) return res.status(400).json({ error: 'Nothing to change' });
    if (wantsStatus && !ADMIN_STATUSES.includes(body.status)) return res.status(400).json({ error: 'Unknown order stage' });
    if (wantsDate && body.estimatedDelivery !== null) {
      const d = String(body.estimatedDelivery);
      if (!DATE_RE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`))) return res.status(400).json({ error: 'Delivery date must look like 2026-12-31' });
    }
    if (wantsPerson && body.deliveryPersonId !== null && !Number.isInteger(Number(body.deliveryPersonId)))
      return res.status(400).json({ error: 'Invalid delivery person' });

    const client = await pool.connect();
    let before, newPerson = null;
    try {
      await client.query('BEGIN');
      const { rows: [o] } = await client.query(
        `SELECT o.*, dp.email AS dp_email FROM orders o LEFT JOIN delivery_people dp ON dp.id=o.delivery_person_id
         WHERE o.id=$1 FOR UPDATE OF o`, [id]);
      if (!o) throw httpError(404, 'Order not found');
      if (o.status === 'cancelled') throw httpError(409, 'The customer cancelled this order, so it cannot be changed.');
      before = o;

      const sets = ['updated_at=NOW()'];
      const vals = [id];
      if (wantsStatus && body.status !== o.status) {
        if (o.payment_status !== 'paid') throw httpError(409, 'This order is not paid yet, so its stage cannot change.');
        vals.push(body.status); sets.push(`status=$${vals.length}`);
        sets.push(body.status === 'delivered' ? 'delivered_at=NOW()' : 'delivered_at=NULL');
      }
      if (wantsDate) { vals.push(body.estimatedDelivery); sets.push(`estimated_delivery=$${vals.length}`); }
      if (wantsPerson) {
        const pid = body.deliveryPersonId === null ? null : Number(body.deliveryPersonId);
        if (pid !== null) {
          const { rows } = await client.query('SELECT * FROM delivery_people WHERE id=$1', [pid]);
          if (!rows.length) throw httpError(404, 'That delivery person no longer exists');
          if (pid !== o.delivery_person_id) newPerson = rows[0];
        }
        vals.push(pid); sets.push(`delivery_person_id=$${vals.length}`);
      }
      await client.query(`UPDATE orders SET ${sets.join(', ')} WHERE id=$1`, vals);
      if (wantsStatus && body.status !== o.status) await recordStage(client, id, body.status, 'admin');
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      return res.status(err.status ?? 500).json({ error: err.message });
    } finally {
      client.release();
    }

    console.log(`🚚 Order ${formatOrderNumber(id)} updated by admin: ${JSON.stringify(body)}`);
    const updated = await adminOrder(id);
    res.json(updated);

    await broadcast(id, [before.dp_email]);   // the old delivery person's list changes too
    if (newPerson) {
      const { rows: [o] } = await pool.query(`SELECT *, to_char(estimated_delivery,'YYYY-MM-DD') AS estimated_delivery FROM orders WHERE id=$1`, [id]);
      notifyDeliveryAssigned(newPerson, o, updated.items, `${webUrl}/deliveries`)
        .catch(err => console.warn('⚠️  Delivery email failed:', err.message));
    }
  });

  // ════════════════════════════════════════════════════════════
  //  ADMIN — DELIVERY STAFF
  // ════════════════════════════════════════════════════════════
  app.get('/api/admin/delivery-people', adminOnly, async (req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT dp.id, dp.name, dp.email, dp.phone, dp.created_at AS "createdAt",
               (SELECT COUNT(*)::int FROM orders o WHERE o.delivery_person_id=dp.id AND o.status NOT IN ('delivered', 'cancelled')) AS "activeOrders",
               EXISTS (SELECT 1 FROM users u WHERE LOWER(u.email)=LOWER(dp.email) AND u.email_verified) AS "hasAccount"
        FROM delivery_people dp ORDER BY dp.name`);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/delivery-people', adminOnly, async (req, res) => {
    const name  = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const phone = String(req.body?.phone ?? '').trim();
    if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Enter the person’s name' });
    if (!EMAIL_RE.test(email) || email.length > 255) return res.status(400).json({ error: 'Enter a valid email address' });
    if (!PHONE_RE.test(phone)) return res.status(400).json({ error: 'Enter a valid mobile number, e.g. +91 98765 43210' });
    try {
      const { rows: [p] } = await pool.query(
        `INSERT INTO delivery_people (name, email, phone) VALUES ($1,$2,$3)
         RETURNING id, name, email, phone, created_at AS "createdAt"`, [name, email, phone]);
      console.log(`🚚 Delivery person added: ${name}`);
      res.status(201).json({ ...p, activeOrders: 0, hasAccount: false });
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ error: 'Someone with this email is already on the list' });
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/admin/delivery-people/:id', adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
    try {
      const { rows: orders } = await pool.query(`SELECT id FROM orders WHERE delivery_person_id=$1`, [id]);
      const { rows: [p] } = await pool.query('DELETE FROM delivery_people WHERE id=$1 RETURNING name, email', [id]);
      if (!p) return res.status(404).json({ error: 'Not found' });
      console.log(`🚚 Delivery person removed: ${p.name} (${orders.length} order(s) unassigned)`);
      res.json({ deleted: true, unassigned: orders.length });
      for (const o of orders) await broadcast(o.id, [p.email]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ════════════════════════════════════════════════════════════
  //  DELIVERY STAFF — their own orders
  // ════════════════════════════════════════════════════════════
  async function deliveryOnly(req, res, next) {
    try {
      const { rows: [u] } = await pool.query('SELECT email, email_verified FROM users WHERE id=$1', [req.userId]);
      if (!u?.email_verified) return res.status(403).json({ error: 'Delivery staff only' });
      const { rows: [p] } = await pool.query('SELECT * FROM delivery_people WHERE LOWER(email)=LOWER($1)', [u.email]);
      if (!p) return res.status(403).json({ error: 'Delivery staff only' });
      req.deliveryPerson = p;
      next();
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  const DELIVERY_SELECT = `
    SELECT o.id, o.status, o.payment_status AS "paymentStatus", o.payment_method AS "paymentMethod",
           o.total::float AS total, o.created_at AS "createdAt",
           to_char(o.estimated_delivery, 'YYYY-MM-DD') AS "estimatedDelivery", o.delivered_at AS "deliveredAt",
           o.first_name || ' ' || o.last_name AS "customerName", o.phone AS "customerPhone",
           o.address_line1 AS "line1", o.address_line2 AS "line2", o.city, o.state, o.zip,
           o.delivery_lat AS lat, o.delivery_lng AS lng, o.distance_km::float AS "distanceKm"
    FROM orders o`;

  const withDeliveryExtras = (rows, items) => rows.map(o => ({
    ...o,
    orderNumber: formatOrderNumber(o.id),
    mapsUrl: o.lat != null
      ? `https://www.google.com/maps/search/?api=1&query=${o.lat},${o.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([o.line1, o.line2, o.city, o.state, o.zip, 'India'].filter(Boolean).join(', '))}`,
    items: items[o.id] ?? [],
  }));

  app.get('/api/delivery/orders', authenticate, deliveryOnly, async (req, res) => {
    try {
      const [active, done] = await Promise.all([
        pool.query(`${DELIVERY_SELECT} WHERE o.delivery_person_id=$1 AND o.status NOT IN ('delivered', 'cancelled')
                    ORDER BY o.estimated_delivery ASC NULLS LAST, o.created_at ASC`, [req.deliveryPerson.id]),
        pool.query(`${DELIVERY_SELECT} WHERE o.delivery_person_id=$1 AND o.status = 'delivered'
                    ORDER BY o.delivered_at DESC NULLS LAST LIMIT 20`, [req.deliveryPerson.id]),
      ]);
      const items = await itemsFor([...active.rows, ...done.rows].map(o => o.id));
      res.json({
        person: { name: req.deliveryPerson.name, phone: req.deliveryPerson.phone },
        active: withDeliveryExtras(active.rows, items),
        delivered: withDeliveryExtras(done.rows, items),
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/delivery/orders/:id/delivered', authenticate, deliveryOnly, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid order id' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [o] } = await client.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [id]);
      if (!o || o.delivery_person_id !== req.deliveryPerson.id) throw httpError(404, 'This order is not assigned to you');
      if (o.status === 'delivered') throw httpError(409, 'Already marked as delivered');
      if (o.status === 'cancelled') throw httpError(409, 'The customer cancelled this order. Do not deliver it.');
      if (o.payment_status !== 'paid') throw httpError(409, 'This order is not paid yet. Please call the shop.');
      await client.query(`UPDATE orders SET status='delivered', delivered_at=NOW(), updated_at=NOW() WHERE id=$1`, [id]);
      await recordStage(client, id, 'delivered', 'delivery');
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      return res.status(err.status ?? 500).json({ error: err.message });
    } finally {
      client.release();
    }
    console.log(`✅ Order ${formatOrderNumber(id)} delivered by ${req.deliveryPerson.name}`);
    res.json({ delivered: true, orderId: id });
    await broadcast(id);
  });

  return { announceNewOrder, orderConfirmed, broadcast, deliverySettings };
}
