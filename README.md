# CactusMart 🌵

Full-stack cactus marketplace selling in Indian rupees (₹): catalog, cart, checkout with
**Razorpay** online payments (UPI / Google Pay, cards, netbanking, wallets), live auctions,
and an admin dashboard.

> New owner? Start with **[HANDOVER.md](HANDOVER.md)**. It lists the steps to bring the
> project, its secrets and its accounts under your control.

## Tech stack

| Part      | Technology |
|-----------|------------|
| Frontend  | **Next.js 16** (App Router) · React 19 · TypeScript · Tailwind CSS 3 |
| Backend   | **Node.js 20+ · Express 4** (ES modules) |
| Database  | **PostgreSQL** 14+ (UTF-8) |
| Auth      | bcryptjs password hashes + JWT in an httpOnly cookie |
| Payments  | **Razorpay** Orders API + Checkout (server-verified signatures and webhook) |
| Images    | Vercel Blob (optional; falls back to local disk) |
| Email/SMS | Nodemailer (SMTP) / Twilio REST API (both optional) |

## How the pieces connect

```
Browser ──▶ Next.js  :5173 ──(proxies /api/* and /images/*)──▶ Express :3000 ──▶ PostgreSQL
            pages + UI                                         API + auth          data
```

The browser only talks to Next.js. `frontend/next.config.mjs` forwards `/api/*` and
`/images/*` to Express, so the login cookie stays first-party and no CORS setup is needed.

## Project structure

```
PoojaNew/
├── backend/                    Node.js + Express API
│   ├── server.js               All API routes, auth middleware, uploads
│   ├── notify.js               Email/SMS for payment approvals (optional)
│   ├── scripts/make-admin.js   Give an account admin rights
│   └── .env.example            Environment variable template
├── frontend/                   Next.js app
│   ├── next.config.mjs         Proxy to the backend + legacy URL redirects
│   └── src/
│       ├── app/                Routes: each folder is a URL (app/home/page.tsx → /home)
│       │   ├── layout.tsx      Root layout: fonts, providers, sidebar/header shell
│       │   └── providers.tsx   Theme, toast, auth, auth-modal and cart contexts
│       ├── views/              The page components (client-side React)
│       ├── components/         Reusable UI (cards, sidebar, header, modals…)
│       ├── context/            App-wide state (auth, cart, theme, toasts)
│       ├── hooks/ services/ types/ utils/
├── database/                   SQL schema + migrations (run in order, see below)
└── docs/                       Reference designs only (an ASP.NET version). Not used at runtime.
```

## Run it locally (Windows / PowerShell)

**Day to day:** from the `PoojaNew` folder, run one command. It starts the private database,
the backend (port 3000) and the website (port 5173) together; open http://localhost:5173.
`Ctrl+C` stops the backend and website.

```powershell
npm run dev
```

**First time on a new computer:** `npm run setup` installs everything, creates the private
database and loads the tables. The steps below explain each part.

Prerequisites: **Node.js 20.9+** and **PostgreSQL 14+** with `psql` on your PATH.

**1. Database.**

*Option A: private database for this project (no admin rights or PostgreSQL password needed).*
This uses the PostgreSQL programs you installed, keeps the data in `.localdb/` (ignored by
git), runs on port **5433**, and writes a generated password into `backend/.env` for you:

```powershell
npm --prefix backend run db:init
```

It isn't a Windows service, so **after restarting the computer, start it again** before the backend:

```powershell
npm --prefix backend run db:start
```

(`db:stop` stops it, and `db:status` shows whether it's running.) Then load the tables with
`setup-db` below.

*Option B: the system-wide PostgreSQL service on port 5432.* Put your PostgreSQL password into
`POSTGRES_URL` in `backend/.env`.

Either way, then run the setup script. It creates the database (UTF-8) and applies every migration. Run it
again any time a new migration file is added; it only applies what's new.

```powershell
npm --prefix backend install; npm --prefix backend run setup-db
```

Or do it by hand with `psql`: create the database as UTF-8, then apply the schema and migrations in this order:

```powershell
psql -U postgres -c "CREATE DATABASE cactusmart ENCODING 'UTF8' TEMPLATE template0;"
```
```powershell
"cactusmart-db","cart-migration","orders-migration","rating-migration","auth-migration","payment-migration","razorpay-migration" | ForEach-Object { psql -U postgres -d cactusmart -f "database/$_.sql" }
```

Already have a database from before? Run only the new migration:

```powershell
psql -U postgres -d cactusmart -f database/razorpay-migration.sql
```

**2. Backend** (terminal 1). Copy the template, then set at least `POSTGRES_URL` and `JWT_SECRET`
(plus the Razorpay keys to take payments; see [Payments with Razorpay](#payments-with-razorpay)):

```powershell
Copy-Item backend/.env.example backend/.env
```
```powershell
npm --prefix backend install; npm --prefix backend run dev
```

**3. Frontend** (terminal 2), then open http://localhost:5173:

```powershell
npm --prefix frontend install; npm --prefix frontend run dev
```

**4. Make yourself admin.** Register in the app, then:

```powershell
npm --prefix backend run make-admin -- you@example.com
```

## Scripts

| Where    | Command                          | What it does |
|----------|----------------------------------|--------------|
| PoojaNew | `npm run dev`                    | Database + backend + website together, in one window |
| PoojaNew | `npm run setup`                  | First-time setup: install, create private database, load tables |
| PoojaNew | `npm run db:start` / `db:stop`   | Start/stop the private database (port 5433) |
| PoojaNew | `npm run make-admin -- <email>`  | Promote a user to admin |
| backend  | `npm run dev`                    | API with auto-restart on file changes (port 3000) |
| backend  | `npm start`                      | API for production |
| backend  | `npm run make-admin -- <email>`  | Promote a user (`--revoke` to demote) |
| frontend | `npm run dev`                    | Next.js dev server (port 5173) |
| frontend | `npm run build` / `npm start`    | Production build / serve it |
| frontend | `npm run typecheck`              | TypeScript check only |

## Environment variables

Backend (`backend/.env`). See `backend/.env.example` for details.

| Variable | Required | Purpose |
|----------|----------|---------|
| `POSTGRES_URL` | yes | Database connection string |
| `JWT_SECRET` | yes in production | Signs login tokens. The server won't start in production without it |
| `PORT`, `NODE_ENV` | no | Default `3000`, `development` |
| `FRONTEND_URL` | no | Extra CORS origin, only for direct (non-proxied) calls |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | to take payments | Razorpay API keys. Without them checkout shows "payments not set up" |
| `RAZORPAY_WEBHOOK_SECRET` | yes in production | Verifies Razorpay webhook calls |
| `SHIPPING_FREE_FROM`, `SHIPPING_FEE`, `TAX_RATE` | no | Pricing rules in ₹. Defaults: free from ₹999, else ₹99, tax 0 |
| `BLOB_READ_WRITE_TOKEN` | no | Store uploaded images in Vercel Blob instead of local disk |
| `SMTP_HOST/PORT/USER/PASS`, `EMAIL_FROM` | no | Payment-decision emails |
| `TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER` | no | Payment-decision SMS |

Frontend (`frontend/.env.local`, optional): `BACKEND_URL` (default `http://localhost:3000`).

## API overview

| Access | Endpoints |
|--------|-----------|
| Public | `GET /api/ping` · `GET /api/config` (currency, shipping, tax, public Razorpay key) · `POST /api/payments/razorpay/webhook` (signature-checked) · `GET /api/categories` · `GET /api/cactus` · `GET /api/cactus/:id` · `GET /api/auctions/active` · `GET /api/auction/:cactusId` · `GET /api/auction/history/:cactusId` · `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` |
| Logged in | `GET /api/auth/me` · `GET /api/auth/my-bids` · `GET /api/auth/my-orders` · `POST /api/auction/bid` · `/api/cart` (GET, POST, PUT, DELETE) · `POST /api/orders` · `GET /api/orders` · `GET /api/orders/:id` (own orders only) · `POST /api/orders/:id/pay` · `POST /api/payments/razorpay/verify` |
| Admin | `POST/PUT/DELETE /api/cactus` · `GET /api/admin/stats` · `GET /api/admin/pending-payments` · `GET /api/admin/payment-audit/:orderId` · `POST /api/admin/verify-payment` · `GET /api/debug/images` |

Security rules the API enforces:
- Admin routes check the user's role **in the database** on every request.
- Order prices, shipping and tax are **computed on the server** from database prices.
  Anything price-related sent by the browser is ignored.
- An order is marked **paid only** after Razorpay's payment signature checks out
  (`/verify`) or Razorpay's signed webhook confirms it. The browser can't mark an order paid.
- Manual UPI orders (`paymentMethod: "googlepay"` + UTR, still used by the mobile app)
  stay `pending_verification` until an admin approves or rejects them. Every decision
  is written to `payment_audit`.

## Payments with Razorpay

**How it works**

1. The customer clicks **Pay**. The server saves the order as `awaiting_payment` and
   creates a Razorpay order for the amount *it* calculated.
2. Razorpay's own secure window opens (UPI / Google Pay, cards, netbanking, wallets).
   Card numbers and UPI PINs never touch CactusMart.
3. On success, the server checks Razorpay's signature and marks the order `paid`.
4. If the customer closes the window, the order stays unpaid and they can finish later
   with **Pay now** on the order page or in My Orders. No duplicate order is created.
5. The **webhook** is a safety net: if the browser closes right after paying, Razorpay
   tells the server directly.

**Set it up (test mode first)**

1. Sign up at razorpay.com and switch the dashboard to **Test Mode**.
2. Go to **Account & Settings → API Keys → Generate Key**, then put both values in
   `backend/.env` as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Restart the backend; it
   should print `💳 Razorpay → ON (test keys)`.
3. Place an order and pay with Razorpay's test cards or test UPI IDs (listed in
   Razorpay's docs under *Test Card Details* / *Test UPI*).
4. **Webhook** (needed once the site is online; Razorpay can't reach `localhost`):
   go to **Account & Settings → Webhooks → Add New Webhook**.
   - URL: `https://<your-backend>/api/payments/razorpay/webhook`
   - Events: `payment.captured`, `order.paid`
   - Choose a secret and put the same value in `RAZORPAY_WEBHOOK_SECRET`.
5. Keep **automatic capture** on (Razorpay's default), so successful payments are captured.

**Going live:** complete Razorpay's KYC, then generate **live** keys (`rzp_live_…`). Put them
only in your production server's environment, and add a separate live-mode webhook.
