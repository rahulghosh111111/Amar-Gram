# Taking ownership of Pushpayan Nursery (formerly CactusMart)

You received this project from someone else. This checklist moves the code, the
secrets and the accounts into **your** control. Work through it top to bottom.

## 0. Where things stand (24 Nov 2026)

- **Code:** this folder. An untouched copy of what you received is in
  `..\PoojaNew-original-backup` (without `node_modules`). Delete it once step 1 is done.
- **History:** none. The project came without git, so nothing records who changed what.
- **Secrets (`backend/.env`):**
  - The database URL points at `localhost`, a PostgreSQL on your own machine.
  - `JWT_SECRET` holds a value the previous developer chose. Replace it (step 2).
  - Blob storage, email and SMS are empty. The email/SMS values were placeholders and
    have been blanked.
- **Deployments:** nothing in the code points at a live server, domain or hosted
  database. Ask the previous developer whether one exists (step 5).

## 1. Put the code under your own version control

Set your identity once per computer (use your own name and email):

```powershell
git config --global user.name "Your Name"
```
```powershell
git config --global user.email "you@example.com"
```

Then create the repository and the first commit:

```powershell
git init
```
```powershell
git add .
```
```powershell
git status
```

Check that **no `.env` file** appears in that list. `.gitignore` already excludes them.

```powershell
git commit -m "Initial commit: the project as received, with security fixes and Next.js frontend"
```

Create a **private** repository on GitHub (github.com → New repository, no README),
then connect and push it (replace the URL with yours):

```powershell
git branch -M main
```
```powershell
git remote add origin https://github.com/YOUR-USERNAME/pushpayan.git
```
```powershell
git push -u origin main
```

From now on, every change you make is recorded and backed up.

## 2. Replace every secret that came with the project

Assume anything the previous developer had access to may still be known to them.

1. **JWT secret.** Generate a new one, then paste it into `backend/.env` as `JWT_SECRET=…`.
   This logs every user out once; that is expected.
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
2. **Database password.** Use your own PostgreSQL user and password in `POSTGRES_URL`.
3. **Any key or token they send you** (Vercel, Gmail, Twilio, payment provider): don't
   reuse it. Create your own (step 4) and ask them to revoke theirs.

## 3. Make yourself the only admin

Register an account in the app, then:

```powershell
npm --prefix backend run make-admin -- you@example.com
```

List who else is an admin, and demote anyone who shouldn't be:

```powershell
psql -U postgres -d cactusmart -c "SELECT username, email FROM users WHERE role = 'admin';"
```
```powershell
npm --prefix backend run make-admin -- someone@example.com --revoke
```

## 4. Accounts to create in your own name (only as you need them)

| Service | What it's for | When |
|---------|---------------|------|
| GitHub (private repo) | Code backup and history | Now |
| Hosted PostgreSQL (Neon, Supabase, Railway…) | Production database | When going live |
| Backend hosting (Render, Railway, Fly.io, a VPS) | Runs the Express API | When going live |
| Vercel | Runs the Next.js frontend, plus Blob storage for images | When going live |
| Razorpay | Online payments (UPI, cards, netbanking, wallets) | Now, in Test Mode; KYC before real money |
| SMTP (Gmail App Password, Brevo, Resend…) | Sign-up codes, restock alerts, order and payment emails | Before going live (sign-up needs it) |
| Google Cloud (OAuth client) | "Continue with Google" on the website and app | Optional; README → "Sign in with Google" |
| Twilio | Payment SMS | Optional |
| Domain registrar | Your own web address | Optional |

## 5. Questions to ask the previous developer (in writing)

- Is there a **live or deployed** version anywhere? What's the URL and which account hosts it?
- Is there a **hosted database with real customer data**? If so, get an export
  (`pg_dump`), then have them delete their copy.
- Are any **accounts in their name**: domain, email, Vercel, Twilio, a UPI/Google Pay
  merchant ID, GitHub repos? Have them transfer each one to you or close it.
- Did they share the `.env` secrets anywhere? Assume yes; step 2 covers it.
- Will they confirm in writing that the code is now **yours to use, change and sell**?
  This matters because Pushpayan Nursery is a business.

## 6. Before taking real orders (known gaps)

These are not bugs introduced by the recent changes. They are features the project
doesn't have yet:

- **Razorpay needs your account.** Payments are built in (see "Payments with Razorpay" in
  README.md), but nothing can be paid until you add your keys. Test with test keys first,
  then complete Razorpay's KYC for live keys. The old fake card form and the PayPal and
  Apple Pay buttons have been removed.
- **Legal pages.** Payment providers check that your site has real Terms, Privacy,
  Refund/Cancellation, Shipping and Contact pages. The footer links lead nowhere yet.
- **Tax.** `TAX_RATE` defaults to 0 (no tax line). Ask your accountant which GST rate
  applies, if any, and set it in `backend/.env`.
- **Unpaid orders are never cleaned up.** Orders the customer never paid for stay
  "awaiting payment" forever. Consider cancelling them after a day or two.
- **Promo codes were removed.** The old ones only changed the number shown in the cart;
  the server never applied them. Add them on the server if you want discounts.
- **The manual Google Pay (UTR) flow still exists on the server** for the mobile app. An
  admin approves those payments in the Admin Dashboard.
- **No password reset** and no rate limit on the login form. (New accounts must confirm their
  Gmail with an emailed code; sign-up and code checks are rate-limited.)
- **Error responses include raw database messages.** Hide them in production.
- **Auctions:** the server only checks that a bid beats the current price, not the bid
  increment. Auctions never "close" or create an order for the winner.
- **Customers get no email on each stage change.** They see it live on the tracking page.
  The shop gets a new-order email, and delivery staff get an email when assigned.
- **Product photos.** The demo catalogue (22 nursery products) has no photos. Upload real
  ones from the Admin dashboard, and fix the names, prices and descriptions to match your
  stock. The old hot-linked cactus photos and placeholder video were removed.
- **Support email.** The order confirmation page shows `support@pushpayan.com`. Change it
  in `frontend/src/views/OrderConfirmationPage.tsx` if your address is different.
- **No automated tests** are in the repo.

## 7. Going live (outline)

1. Create a hosted PostgreSQL database. Run the migrations from README.md against it
   (`psql "<your hosted URL>" -f database/…`).
2. Deploy `backend/` and set these environment variables: `POSTGRES_URL`, `JWT_SECRET`,
   `NODE_ENV=production`, `BLOB_READ_WRITE_TOKEN`, `RAZORPAY_KEY_ID`,
   `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Most hosts wipe local disk, so
   uploads need Blob or another file store. Add the Razorpay webhook pointing at
   `https://<your-backend>/api/payments/razorpay/webhook`.
3. Deploy `frontend/` to Vercel (root directory `frontend`) with
   `BACKEND_URL=https://<your-backend-address>`.
4. Run `make-admin` against the production database, with `POSTGRES_URL` pointing at it.
5. Turn on automatic daily backups for the database.
