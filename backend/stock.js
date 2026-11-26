// stock.js — "Out of stock" switch for admins and "Notify me" for customers.
//
// When an admin switches a product back to In Stock (or presses "Notify"),
// everyone waiting for it gets a "back in stock" email with the picture and a
// Shop Now button. The button goes to <website>/open/product/<id>, which opens
// the product in the Pushpayan app when it is installed and on the website
// otherwise.

import { sendRestockEmail, notificationStatus } from './notify.js';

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
      const { rows: [before] } = await pool.query('SELECT in_stock, name FROM cactus WHERE id=$1', [id]);
      if (!before) return res.status(404).json({ error: 'Product not found' });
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
}
