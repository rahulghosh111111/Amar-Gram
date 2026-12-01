// stock.js — "Out of stock" switch for admins and "Notify me" for customers.
//
// When an admin switches a product back to In Stock (or presses "Notify"),
// everyone waiting for it gets a "back in stock" email with the picture and a
// Shop Now button. The button goes to <website>/open/product/<id>, which opens
// the product in the Amar Gram app when it is installed and on the website
// otherwise.

import { sendRestockEmail, notificationStatus } from './notify.js';

// ── Stock quantity ──────────────────────────────────────────────────────────
// Products from the inventory sheet have a stock quantity. Placing an order
// takes it off the shelf; cancelling the order (or rejecting its payment) puts
// it back. A product whose quantity reaches 0 is switched to Out of Stock.
// Products without a quantity (stock_qty NULL) are only controlled by the switch.

/** Take an order's items off the shelf. Call inside the order's transaction. */
export async function takeStock(client, orderId) {
  await client.query(
    `UPDATE cactus c SET stock_qty = GREATEST(c.stock_qty - oi.quantity, 0),
                         in_stock  = c.in_stock AND c.stock_qty - oi.quantity > 0,
                         updated_at = NOW()
     FROM order_items oi WHERE oi.order_id=$1 AND oi.cactus_id=c.id AND c.stock_qty IS NOT NULL`, [orderId]);
  await client.query('UPDATE orders SET stock_taken=true WHERE id=$1', [orderId]);
}

/** Put a cancelled order's items back on the shelf (once). Call inside a transaction. */
export async function returnStock(client, orderId) {
  const { rowCount } = await client.query(
    'UPDATE orders SET stock_taken=false WHERE id=$1 AND stock_taken', [orderId]);
  if (!rowCount) return;
  await client.query(
    `UPDATE cactus c SET in_stock  = c.in_stock OR (c.stock_qty = 0 AND NOT c.archived),
                         stock_qty = c.stock_qty + oi.quantity,
                         updated_at = NOW()
     FROM order_items oi WHERE oi.order_id=$1 AND oi.cactus_id=c.id AND c.stock_qty IS NOT NULL`, [orderId]);
}

/** Read the grocery fields of the admin product form. Empty fields become NULL. */
export function groceryFields(fields) {
  const str  = f => String((Array.isArray(f) ? f[0] : f) ?? '').trim();
  const date = (f, label) => {
    const v = str(f);
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) throw new Error(`${label} must be a date (YYYY-MM-DD)`);
    return v;
  };
  try {
    const qty = str(fields.stockQty);
    const stockQty = qty === '' ? null : Number(qty);
    if (stockQty != null && (!Number.isInteger(stockQty) || stockQty < 0 || stockQty > 1_000_000))
      throw new Error('Stock quantity must be a whole number, 0 or more');
    const mfdDate = date(fields.mfdDate, 'MFD');
    const expiryDate = date(fields.expiryDate, 'Expiry date');
    if (mfdDate && expiryDate && expiryDate < mfdDate) throw new Error('Expiry date is before the MFD');
    return {
      nameBn:   str(fields.nameBn).slice(0, 200) || null,
      packSize: str(fields.packSize).slice(0, 50) || null,
      sku:      str(fields.sku).slice(0, 40).toUpperCase() || null,
      stockQty, mfdDate, expiryDate,
    };
  } catch (err) {
    return { error: err.message };
  }
}

export function registerStockRoutes(app, { pool, authenticate, adminOnly, webUrl }) {
  const absolute = url => (!url ? null : /^https?:\/\//i.test(url) ? url : `${webUrl}${url.startsWith('/') ? '' : '/'}${url}`);

  /** Email everyone still waiting for this product. Returns how many were emailed. */
  async function sendRestockAlerts(cactusId) {
    const { rows: [p] } = await pool.query(
      `SELECT c.id, c.name, c.description, c.base_price::float AS price, c.in_stock, cat.name AS "categoryName",
              (SELECT url FROM media WHERE cactus_id=c.id AND type='Image' ORDER BY sort_order ASC NULLS LAST LIMIT 1) AS "imageUrl"
       FROM cactus c LEFT JOIN categories cat ON cat.id=c.category_id WHERE c.id=$1`, [cactusId]);
    if (!p || !p.in_stock) return 0;

    const { rows: waiting } = await pool.query(
      `SELECT sa.id, u.email, u.username FROM stock_alerts sa JOIN users u ON u.id=sa.user_id
       WHERE sa.cactus_id=$1 AND sa.notified_at IS NULL`, [cactusId]);
    if (!waiting.length || !notificationStatus().email) return 0;

    const product = { ...p, imageUrl: absolute(p.imageUrl), shopUrl: `${webUrl}/open/product/${p.id}` };
    let sent = 0;
    for (const w of waiting) {
      try {
        await sendRestockEmail(w.email, w.username, product);
        await pool.query('UPDATE stock_alerts SET notified_at=NOW() WHERE id=$1', [w.id]);
        sent++;
      } catch (err) {
        console.warn(`⚠️  Restock email to ${w.email} failed:`, err.message);
      }
    }
    console.log(`🔔 "${p.name}" back in stock: emailed ${sent} of ${waiting.length} waiting customer(s)`);
    return sent;
  }

  // ── Customer: is this product on my "notify me" list? ─────────────────────
  app.get('/api/cactus/:id/notify-me', authenticate, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product id' });
    const { rows } = await pool.query(
      'SELECT 1 FROM stock_alerts WHERE cactus_id=$1 AND user_id=$2 AND notified_at IS NULL', [id, req.userId]);
    res.json({ subscribed: rows.length > 0 });
  });

  app.post('/api/cactus/:id/notify-me', authenticate, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product id' });
    try {
      const { rows: [p] } = await pool.query('SELECT in_stock FROM cactus WHERE id=$1', [id]);
      if (!p) return res.status(404).json({ error: 'Product not found' });
      if (p.in_stock) return res.status(409).json({ error: 'This product is in stock. You can buy it now.' });
      await pool.query(
        `INSERT INTO stock_alerts (cactus_id, user_id) VALUES ($1,$2)
         ON CONFLICT (cactus_id, user_id) DO UPDATE SET notified_at=NULL, created_at=NOW()`, [id, req.userId]);
      res.json({ subscribed: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/cactus/:id/notify-me', authenticate, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product id' });
    await pool.query('DELETE FROM stock_alerts WHERE cactus_id=$1 AND user_id=$2', [id, req.userId]);
    res.json({ subscribed: false });
  });

  // ── Admin: how many people wait for each product ──────────────────────────
  app.get('/api/admin/stock-alerts', adminOnly, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT cactus_id AS "cactusId", COUNT(*)::int AS waiting FROM stock_alerts
       WHERE notified_at IS NULL GROUP BY cactus_id`);
    res.json(Object.fromEntries(rows.map(r => [r.cactusId, r.waiting])));
  });

  // ── Admin: switch In Stock / Out of Stock ─────────────────────────────────
  app.post('/api/admin/cactus/:id/stock', adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || typeof req.body?.inStock !== 'boolean')
      return res.status(400).json({ error: 'Send { inStock: true | false }' });
    try {
      const { rows: [before] } = await pool.query('SELECT in_stock, name, stock_qty FROM cactus WHERE id=$1', [id]);
      if (!before) return res.status(404).json({ error: 'Product not found' });
      if (req.body.inStock && before.stock_qty === 0)
        return res.status(409).json({ error: 'Stock quantity is 0. Edit the product and enter the new stock quantity: it switches back to In Stock by itself.' });
      await pool.query('UPDATE cactus SET in_stock=$2, updated_at=NOW() WHERE id=$1', [id, req.body.inStock]);
      console.log(`📦 "${before.name}" marked ${req.body.inStock ? 'IN stock' : 'OUT of stock'}`);

      let notified = 0;
      if (req.body.inStock && !before.in_stock) notified = await sendRestockAlerts(id);
      res.json({ inStock: req.body.inStock, notified, emailReady: notificationStatus().email });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Admin: send the "back in stock" email now ─────────────────────────────
  app.post('/api/admin/cactus/:id/notify-subscribers', adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product id' });
    try {
      const { rows: [p] } = await pool.query('SELECT in_stock FROM cactus WHERE id=$1', [id]);
      if (!p) return res.status(404).json({ error: 'Product not found' });
      if (!p.in_stock) return res.status(409).json({ error: 'Mark the product In Stock first, then notify.' });
      if (!notificationStatus().email) return res.status(503).json({ error: 'Email is not set up on the server (SMTP settings in backend/.env).' });
      res.json({ notified: await sendRestockAlerts(id) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return { sendRestockAlerts };
}
