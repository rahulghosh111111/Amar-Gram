# CactusMart 🌵

Full-stack cactus marketplace: catalog, cart, checkout (including Google Pay / UPI
payments that an admin verifies by hand), live auctions, and an admin dashboard.

> New owner? Start with **[HANDOVER.md](HANDOVER.md)**. It lists the steps to bring the
> project, its secrets and its accounts under your control.

## Tech stack

| Part      | Technology |
|-----------|------------|
| Frontend  | **Next.js 16** (App Router) · React 19 · TypeScript · Tailwind CSS 3 |
| Backend   | **Node.js 20+ · Express 4** (ES modules) |
| Database  | **PostgreSQL** 14+ (UTF-8) |
| Auth      | bcryptjs password hashes + JWT in an httpOnly cookie |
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

Prerequisites: **Node.js 20.9+** and **PostgreSQL 14+** with `psql` on your PATH.

**1. Database.** Create it as UTF-8, then apply the schema and migrations in this order:

```powershell
psql -U postgres -c "CREATE DATABASE cactusmart ENCODING 'UTF8' TEMPLATE template0;"
```
```powershell
"cactusmart-db","cart-migration","orders-migration","rating-migration","auth-migration","payment-migration" | ForEach-Object { psql -U postgres -d cactusmart -f "database/$_.sql" }
```

**2. Backend** (terminal 1). Copy the template, then set at least `POSTGRES_URL` and `JWT_SECRET`:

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
| `BLOB_READ_WRITE_TOKEN` | no | Store uploaded images in Vercel Blob instead of local disk |
| `SMTP_HOST/PORT/USER/PASS`, `EMAIL_FROM` | no | Payment-decision emails |
| `TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER` | no | Payment-decision SMS |

Frontend (`frontend/.env.local`, optional): `BACKEND_URL` (default `http://localhost:3000`).

## API overview

| Access | Endpoints |
|--------|-----------|
| Public | `GET /api/ping` · `GET /api/categories` · `GET /api/cactus` · `GET /api/cactus/:id` · `GET /api/auctions/active` · `GET /api/auction/:cactusId` · `GET /api/auction/history/:cactusId` · `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` |
| Logged in | `GET /api/auth/me` · `GET /api/auth/my-bids` · `GET /api/auth/my-orders` · `POST /api/auction/bid` · `/api/cart` (GET, POST, PUT, DELETE) · `POST /api/orders` · `GET /api/orders` · `GET /api/orders/:id` (own orders only) |
| Admin | `POST/PUT/DELETE /api/cactus` · `GET /api/admin/stats` · `GET /api/admin/pending-payments` · `GET /api/admin/payment-audit/:orderId` · `POST /api/admin/verify-payment` · `GET /api/debug/images` |

Security rules the API enforces:
- Admin routes check the user's role **in the database** on every request.
- Order prices, shipping (free from $75, else $9.99) and tax (8%) are **computed on the
  server** from database prices. Anything price-related sent by the browser is ignored.
- Google Pay orders need a UPI transaction ID (UTR). They stay `pending_verification`
  until an admin approves or rejects them, and every decision is written to `payment_audit`.
