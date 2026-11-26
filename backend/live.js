// live.js — real-time updates with Server-Sent Events.
//
// The website (and anything else that can read an event stream) opens
// GET /api/events once. When an order changes, the server pushes a small
// "order" event to everyone who should see it: the customer who placed it,
// every admin, and the delivery person it is assigned to. Clients then
// re-load the order. The mobile app polls instead, so it needs nothing here.

const clients = new Set();   // { res, userId, isAdmin, email }

export function addLiveClient(req, res, info) {
  res.writeHead(200, {
    'Content-Type':      'text/event-stream; charset=utf-8',
    'Cache-Control':     'no-cache, no-transform',   // no-transform stops proxies from gzipping (and buffering) it
    Connection:          'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 5000\n\n');
  res.write(`event: hello\ndata: {}\n\n`);

  const client = { res, ...info };
  clients.add(client);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => { clearInterval(ping); clients.delete(client); });
}

/**
 * Tell interested clients that an order changed.
 * @param {{ orderId: number, userId?: string|null, deliveryEmail?: string|null, status?: string }} change
 */
export function publishOrderChange({ orderId, userId = null, deliveryEmail = null, status = null }) {
  const payload = `event: order\ndata: ${JSON.stringify({ orderId, status })}\n\n`;
  const email = deliveryEmail?.toLowerCase() ?? null;
  for (const c of clients) {
    if (c.isAdmin || (userId && c.userId === userId) || (email && c.email === email)) {
      try { c.res.write(payload); } catch { /* the socket closed; 'close' cleans it up */ }
    }
  }
}

export function publishToAdmins(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) if (c.isAdmin) { try { c.res.write(payload); } catch { /* closed */ } }
}

export const liveClientCount = () => clients.size;
