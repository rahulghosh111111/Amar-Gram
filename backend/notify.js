// notify.js — emails (and optional SMS) sent by the shop.
//
// Both channels are optional and best-effort:
//   • Email is sent when SMTP_HOST, SMTP_USER and SMTP_PASS are set.
//   • SMS is sent when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and
//     TWILIO_FROM_NUMBER are set (uses Twilio's REST API directly, so no
//     extra npm package is needed).
// A failure is logged and never undoes what the admin or customer did.
// The one exception is the sign-up code: without email nobody can confirm
// their address, so sendOtpEmail() throws when email is not set up.

import nodemailer from 'nodemailer';

const env = (key) => (process.env[key] ?? '').trim();

export function notificationStatus() {
  return {
    email: Boolean(env('SMTP_HOST') && env('SMTP_USER') && env('SMTP_PASS')),
    sms:   Boolean(env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') && env('TWILIO_FROM_NUMBER')),
  };
}

let transporter;
function getTransporter() {
  if (!transporter) {
    const port = Number(env('SMTP_PORT') || 587);
    transporter = nodemailer.createTransport({
      host:   env('SMTP_HOST'),
      port,
      secure: port === 465,
      auth:   { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
    });
  }
  return transporter;
}

export async function sendEmail(to, subject, text, html) {
  if (!notificationStatus().email || !to || (Array.isArray(to) && !to.length)) return false;
  await getTransporter().sendMail({
    from: env('EMAIL_FROM') || `Amar Gram <${env('SMTP_USER')}>`,
    to, subject, text, ...(html ? { html } : {}),
  });
  console.log(`📧 Email sent to ${Array.isArray(to) ? `${to.length} people` : to}: ${subject}`);
  return true;
}

async function sendSms(to, body) {
  // Twilio needs E.164 numbers, e.g. +919876543210
  if (!notificationStatus().sms || !to || !/^\+\d{8,15}$/.test(to.replace(/[\s-]/g, ''))) return;
  const sid = env('TWILIO_ACCOUNT_SID');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method:  'POST',
    headers: {
      Authorization:  'Basic ' + Buffer.from(`${sid}:${env('TWILIO_AUTH_TOKEN')}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to.replace(/[\s-]/g, ''), From: env('TWILIO_FROM_NUMBER'), Body: body }),
  });
  if (!res.ok) throw new Error(`Twilio responded ${res.status}: ${await res.text()}`);
  console.log(`📱 SMS sent to ${to}`);
}

/**
 * Tell the customer whether their Google Pay payment was approved or rejected.
 * @param {object} order  a row from the orders table (snake_case columns)
 * @param {'approved'|'rejected'} action
 * @param {string} note   rejection reason (optional for approvals)
 */
export async function notifyPaymentDecision(order, action, note) {
  const orderNumber = `AG-${String(order.id).padStart(6, '0')}`;
  const amount      = `₹${Number(order.total).toFixed(2)}`;
  const approved    = action === 'approved';

  const subject = approved
    ? `Payment confirmed for Amar Gram order ${orderNumber}`
    : `Payment issue with Amar Gram order ${orderNumber}`;
  const text = approved
    ? `Hi ${order.first_name}, we have verified your Google Pay payment of ${amount} for order ${orderNumber}. We will start preparing your order now. 🧺`
    : `Hi ${order.first_name}, we could not verify the Google Pay payment for order ${orderNumber}.` +
      (note ? ` Reason: ${note}.` : '') +
      ' Please reply to this email or contact Amar Gram support.';

  const results = await Promise.allSettled([
    sendEmail(order.email, subject, text),
    sendSms(order.phone ?? '', text),
  ]);
  for (const r of results) {
    if (r.status === 'rejected') console.warn('⚠️  Notification failed:', r.reason?.message ?? r.reason);
  }
}

// ════════════════════════════════════════════════════════════
//  HTML emails
// ════════════════════════════════════════════════════════════
const GREEN = '#B4532A', TERRACOTTA = '#C24A35', SAGE = '#FBEDE3';   // GREEN = brand orange (name kept)
const orderNo = id => `AG-${String(id).padStart(6, '0')}`;
const rupees  = n => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function layout(title, inner) {
  return `<!doctype html><html><body style="margin:0;background:#F8F9F6;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F9F6;padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb">
<tr><td style="background:${GREEN};padding:18px 24px;color:#ffffff;font-size:18px;font-weight:bold;letter-spacing:2px">🧺 AMAR GRAM · আমার গ্রাম</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 14px;font-size:20px;color:${GREEN}">${escapeHtml(title)}</h1>
${inner}
</td></tr>
<tr><td style="padding:14px 24px;background:${SAGE};font-size:12px;color:#4b5563">Amar Gram · Groceries and daily essentials, delivered to your home</td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href, label) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:${TERRACOTTA};color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 26px;border-radius:10px">${escapeHtml(label)}</a>`;

function itemsTable(items) {
  const rows = (items ?? []).map(i => `<tr>
<td style="padding:6px 0;border-bottom:1px solid #f1f5f9">${escapeHtml(i.name)} × ${Number(i.quantity)}</td>
<td style="padding:6px 0;border-bottom:1px solid #f1f5f9;text-align:right">${rupees(Number(i.unitPrice) * Number(i.quantity))}</td></tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${rows}</table>`;
}

function addressLines(o) {
  return [`${o.first_name} ${o.last_name}`, o.address_line1, o.address_line2, `${o.city}, ${o.state} ${o.zip}`, o.phone]
    .filter(Boolean).map(escapeHtml).join('<br>');
}

/** The 6-digit code that confirms a new account. Throws if email is not set up. */
export async function sendOtpEmail(to, code, username) {
  const text = `Hi ${username}, your Amar Gram sign-up code is ${code}. It expires in 10 minutes. If you did not try to sign up, ignore this email.`;
  const html = layout('Confirm your email', `
<p style="font-size:15px">Hi ${escapeHtml(username)}, use this code to finish creating your Amar Gram account:</p>
<p style="font-size:34px;font-weight:bold;letter-spacing:10px;color:${GREEN};background:${SAGE};text-align:center;padding:14px;border-radius:10px;margin:18px 0">${escapeHtml(code)}</p>
<p style="font-size:13px;color:#6b7280">The code expires in 10 minutes. If you did not try to sign up, you can ignore this email.</p>`);
  const sent = await sendEmail(to, `${code} is your Amar Gram code`, text, html);
  if (!sent) throw new Error('Email is not set up on the server');
}

/**
 * Tell the shop owner(s) about a new order.
 * @param {string[]} recipients
 * @param {object} order   orders row (snake_case)
 * @param {Array<{name,quantity,unitPrice}>} items
 * @param {string} adminUrl link to the admin page
 */
export async function notifyAdminsNewOrder(recipients, order, items, adminUrl) {
  if (!recipients?.length) return;
  const num = orderNo(order.id);
  const status = order.payment_status === 'paid'
    ? 'Paid online (Razorpay)'
    : `Google Pay / UPI: check the payment (UTR ${order.transaction_id ?? 'not given'})`;
  const text = `New order ${num}: ${rupees(order.total)}, ${status}\n` +
    (items ?? []).map(i => `• ${i.name} × ${i.quantity}`).join('\n') +
    `\nDeliver to: ${order.first_name} ${order.last_name}, ${order.address_line1}, ${order.city} ${order.zip}${order.phone ? `, ${order.phone}` : ''}` +
    (order.distance_km != null ? `\nDistance: about ${order.distance_km} km` : '') + `\n\nOpen the admin page: ${adminUrl}`;
  const html = layout(`New order ${num}`, `
<p style="font-size:15px;margin:0 0 6px"><strong>${rupees(order.total)}</strong> · ${escapeHtml(status)}</p>
${order.distance_km != null ? `<p style="font-size:13px;color:#6b7280;margin:0 0 14px">About ${escapeHtml(order.distance_km)} km from the shop</p>` : ''}
${itemsTable(items)}
<p style="font-size:14px;margin:16px 0 4px;font-weight:bold">Deliver to</p>
<p style="font-size:14px;margin:0 0 20px;line-height:1.5">${addressLines(order)}</p>
${button(adminUrl, 'Open admin orders')}`);
  await sendEmail(recipients, `🧺 New order ${num}: ${rupees(order.total)}`, text, html);
}

/**
 * "Back in stock" email with the product picture and a Shop Now button.
 * @param {string} to
 * @param {string} username
 * @param {{ name, price, categoryName, description, imageUrl, shopUrl }} product
 */
export async function sendRestockEmail(to, username, product) {
  const text = `Hi ${username}, good news: ${product.name} is back in stock at Amar Gram for ${rupees(product.price)}. Shop now: ${product.shopUrl}`;
  const img = product.imageUrl
    ? `<img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" width="512" style="width:100%;max-width:512px;border-radius:12px;display:block;margin:0 0 16px">`
    : `<div style="font-size:64px;text-align:center;background:${SAGE};border-radius:12px;padding:30px 0;margin:0 0 16px">🛒</div>`;
  const full = String(product.description ?? '');
  const desc = full.length > 220 ? `${full.slice(0, 220)}…` : full;
  const html = layout('It’s back in stock! 🌱', `
<p style="font-size:15px;margin:0 0 16px">Hi ${escapeHtml(username)}, you asked us to tell you when this is available again:</p>
${img}
<p style="font-size:18px;font-weight:bold;margin:0;color:${GREEN}">${escapeHtml(product.name)}</p>
<p style="font-size:13px;color:#6b7280;margin:4px 0 8px">${escapeHtml(product.categoryName ?? '')}</p>
<p style="font-size:20px;font-weight:bold;color:${TERRACOTTA};margin:0 0 10px">${rupees(product.price)}</p>
${desc ? `<p style="font-size:14px;line-height:1.5;margin:0 0 20px">${escapeHtml(desc)}</p>` : ''}
${button(product.shopUrl, 'Shop Now')}
<p style="font-size:12px;color:#9ca3af;margin:18px 0 0">Opens in the Amar Gram app if you have it, otherwise on our website. Stock is limited, so it may sell out again.</p>`);
  await sendEmail(to, `🌱 ${product.name} is back in stock`, text, html);
}

/** Tell a delivery person that an order was assigned to them. */
export async function notifyDeliveryAssigned(person, order, items, deliveriesUrl) {
  const num = orderNo(order.id);
  // estimated_delivery is a plain 'YYYY-MM-DD' date
  const when = order.estimated_delivery
    ? new Date(`${String(order.estimated_delivery).slice(0, 10)}T00:00:00Z`)
        .toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : 'not set yet';
  const text = `Hi ${person.name}, order ${num} has been assigned to you. Deliver to: ${order.first_name} ${order.last_name}, ${order.address_line1}, ${order.city} ${order.zip}${order.phone ? `, ${order.phone}` : ''}. Delivery date: ${when}. Open your deliveries: ${deliveriesUrl}`;
  const html = layout(`New delivery: ${num}`, `
<p style="font-size:15px;margin:0 0 14px">Hi ${escapeHtml(person.name)}, this order has been assigned to you. Delivery date: <strong>${escapeHtml(when)}</strong>.</p>
${itemsTable(items)}
<p style="font-size:14px;margin:16px 0 4px;font-weight:bold">Deliver to</p>
<p style="font-size:14px;margin:0 0 20px;line-height:1.5">${addressLines(order)}</p>
${button(deliveriesUrl, 'Open my deliveries')}
<p style="font-size:12px;color:#9ca3af;margin:18px 0 0">Sign in with this email address to see your deliveries and mark them as delivered.</p>`);
  await sendEmail(person.email, `🚚 Delivery assigned: ${num}`, text, html);
}

/** Tell the shop that a customer cancelled an order (so it is not packed or delivered). */
export async function notifyAdminsOrderCancelled(recipients, order, items, adminUrl) {
  if (!recipients?.length) return;
  const num = orderNo(order.id);
  const paid = order.payment_status === 'paid';
  const text = `Order ${num} (${rupees(order.total)}) was cancelled by ${order.first_name} ${order.last_name}. ` +
    `Do not pack or deliver it.${paid ? ' It was already paid; products are non-refundable.' : ''}\n` +
    (items ?? []).map(i => `• ${i.name} × ${i.quantity}`).join('\n') + `\n\nAdmin page: ${adminUrl}`;
  const html = layout(`Order ${num} was cancelled`, `
<p style="font-size:15px;margin:0 0 6px">${escapeHtml(order.first_name)} ${escapeHtml(order.last_name)} cancelled this order. <strong>Do not pack or deliver it.</strong></p>
<p style="font-size:13px;color:#6b7280;margin:0 0 14px">${rupees(order.total)} · ${paid ? 'Was paid (products are non-refundable)' : 'Not paid'}</p>
${itemsTable(items)}
<p style="margin:20px 0 0">${button(adminUrl, 'Open admin orders')}</p>`);
  await sendEmail(recipients, `✖ Order ${num} cancelled by the customer`, text, html);
}

// ── Sellers (marketplace) ─────────────────────────────────────────────────────
export async function notifyAdminsNewSeller(recipients, seller, adminUrl) {
  if (!recipients?.length) return;
  const text = `New seller application: ${seller.shop_name} (${seller.owner_name}, ${seller.city}). Review it: ${adminUrl}`;
  const html = layout('New seller application', `
<p style="font-size:15px;margin:0 0 6px"><strong>${escapeHtml(seller.shop_name)}</strong> wants to sell on Amar Gram.</p>
<p style="font-size:13px;color:#6b7280;margin:0 0 14px">${escapeHtml(seller.owner_name)} · ${escapeHtml(seller.city)}, ${escapeHtml(seller.state)} · ${escapeHtml(seller.phone)}</p>
<p style="margin:20px 0 0">${button(adminUrl, 'Review the application')}</p>`);
  await sendEmail(recipients, `🏪 New seller application: ${seller.shop_name}`, text, html);
}

export async function notifySellerDecision(seller, status, note, dashboardUrl) {
  const approved = status === 'approved';
  const title = approved ? 'Your shop is approved 🎉'
    : status === 'suspended' ? 'Your seller account is paused' : 'Your seller application needs changes';
  const body = approved
    ? 'You can now add your products from the Seller Dashboard. Each product is checked by our team before it appears in the shop.'
    : `Reason: ${note || 'not given'}. ${status === 'suspended' ? 'Your products are hidden until this is resolved.' : 'Please correct your details and send the application again.'}`;
  const text = `Hi ${seller.owner_name}, ${title}. ${body} ${dashboardUrl}`;
  const html = layout(title, `
<p style="font-size:15px;margin:0 0 6px">Hi ${escapeHtml(seller.owner_name)},</p>
<p style="font-size:15px;margin:0 0 14px">${escapeHtml(body)}</p>
<p style="margin:20px 0 0">${button(dashboardUrl, approved ? 'Open Seller Dashboard' : 'Open my application')}</p>`);
  await sendEmail(seller.email, `${title} · ${seller.shop_name}`, text, html);
}
