// notify.js — customer notifications for payment-verification decisions.
//
// Both channels are optional and best-effort:
//   • Email is sent when SMTP_HOST, SMTP_USER and SMTP_PASS are set.
//   • SMS is sent when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and
//     TWILIO_FROM_NUMBER are set (uses Twilio's REST API directly, so no
//     extra npm package is needed).
// A failure is logged and never undoes the admin's decision.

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

async function sendEmail(to, subject, text) {
  if (!notificationStatus().email || !to) return;
  await getTransporter().sendMail({
    from: env('EMAIL_FROM') || env('SMTP_USER'),
    to, subject, text,
  });
  console.log(`📧 Email sent to ${to}: ${subject}`);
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
  const orderNumber = `PN-${String(order.id).padStart(6, '0')}`;
  const amount      = `$${Number(order.total).toFixed(2)}`;
  const approved    = action === 'approved';

  const subject = approved
    ? `Payment confirmed for Pushpayan Nursery order ${orderNumber}`
    : `Payment issue with Pushpayan Nursery order ${orderNumber}`;
  const text = approved
    ? `Hi ${order.first_name}, we have verified your Google Pay payment of ${amount} for order ${orderNumber}. We will start preparing your order now. 🌸`
    : `Hi ${order.first_name}, we could not verify the Google Pay payment for order ${orderNumber}.` +
      (note ? ` Reason: ${note}.` : '') +
      ' Please reply to this email or contact Pushpayan Nursery support.';

  const results = await Promise.allSettled([
    sendEmail(order.email, subject, text),
    sendSms(order.phone ?? '', text),
  ]);
  for (const r of results) {
    if (r.status === 'rejected') console.warn('⚠️  Notification failed:', r.reason?.message ?? r.reason);
  }
}
