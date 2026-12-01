<p align="center"><img src="frontend/public/brand/amargram-logo.png" alt="Amar Gram – আমার গ্রাম" width="300"></p>

# Amar Gram (আমার গ্রাম)

Online grocery mart, selling in Indian rupees (₹): **1,019 products in 41 categories**
(fresh fruits and vegetables, rice and grains, dal, spices, oils, dairy and eggs, meat and fish,
snacks, beverages, household cleaning, personal care, baby products, stationery and more), each
with its **English and Bengali name**, pack size, stock quantity, MFD, expiry date and SKU.

### The inventory sheet

The catalogue comes from `Complete_Grocery_Mart_Inventory_English_Bengali.xlsx` and is loaded by
`database/amargram-catalog-migration.sql` (applied by `npm run setup-db`). The sheet's prices,
stock and dates are **sample values**: correct them from the Admin dashboard (Inventory → Edit)
before going live. On the Admin dashboard the **Expired**, **Expiring in 7 days**, **Low stock**
and **Out of stock** filters show what needs attention.

- **Stock quantity**: an order takes the items off the shelf; cancelling it (or rejecting its
  payment) puts them back. At 0 the product switches to Out of Stock by itself, and entering new
  stock switches it back (and emails everyone who tapped *Notify me*).
- **Expiry date**: a product past its expiry date can't be bought until its date or stock is updated.
- **Search** matches English names, Bengali names and SKUs.

### Sellers (other shops selling on Amar Gram)

Like Amazon / Flipkart marketplaces, other shop owners can sell through Amar Gram:

1. **Apply** on `/sell` (sidebar → *Sell on Amar Gram*): shop and pickup address, PAN, GSTIN
   (optional), FSSAI number (required to sell food), bank account / UPI for payouts, and the seller terms.
2. **Admin approves** in Admin dashboard → *Sellers* → *Seller applications* (or rejects / suspends with
   a reason the seller sees) and can set that seller's commission.
3. **Seller lists products** on `/seller` (*Seller Dashboard*). Every new product and every edit waits in
   *Products to review* until an admin approves it; only then do customers see it ("Sold by <shop>").
4. **Orders**: customers pay Amar Gram. Each sold item records the seller and commission. The seller sees
   what to pack and marks it packed; Amar Gram delivers.
5. **Payouts**: after delivery, *Payouts due* shows what each seller is owed (sale − commission) with their
   bank details. Pay from your bank / UPI, then record the UTR there; the seller sees it under *Earnings*.

**Paid ads.** Sellers can advertise a live product from *Seller Dashboard → Advertise*: a monthly price of at
least `AD_MIN_MONTHLY_RATE` (default ₹70) for 1–12 months, paid by UPI to `UPI_ID` with the transaction
reference. In Admin → *Sellers* → *Ads* you check the payment and press *Payment received · Start*. Running ads
appear in the home page slides and at the top of the product lists (default order); the highest monthly price is
shown first, and ads end on their own after the paid months.

`SELLER_COMMISSION_RATE` in `backend/.env` is the default commission (0.10 = 10 %). Suspending a seller hides
all their products. Have the seller terms (`frontend/src/utils/seller.ts`) checked by a lawyer / CA, and ask your
CA about GST TCS and income-tax TDS on marketplace sales before taking on sellers.

Catalogue, cart, checkout with **Razorpay** online payments (UPI / Google Pay, cards,
netbanking, wallets), sellers with paid ads, and an admin dashboard. Also:

- **Sign in with Google**, or register with a Gmail address + strong password confirmed by a
  6-digit email code
- **Delivery within 40 km** of the nursery, checked at checkout (typed address or the
  customer's current location)
- **Out of Stock** switch per product, with **Notify me** and an automatic back-in-stock email
  whose Shop Now button opens the product in the app (or on the website)
- **Order tracking** for customers: 6-stage timeline, delivery date, the delivery person's
  name and mobile, and a WhatsApp help button with the order ID
- **Cancel order** for customers until the order leaves the nursery. **All products are
  non-refundable**; product pages, checkout and the cancel dialog say so
- Product pages show **related products**, **recently viewed** and **shop by category**,
  with the care tips folded away until tapped
- **Orders** on the admin dashboard (counts for today, to verify, to deliver…), a new-order
  email to the shop, and **delivery staff** who mark orders delivered from their phone;
  every change shows up live for the customer and the admin

A separate mobile app
([Pushpayan-MobileApp](https://github.com/rahulghosh111111/Pushpayan-MobileApp)) uses the
same backend.

The project started life as "CactusMart". Some names inside the code still say so and are
safe to leave: the database is called `cactusmart`, the products table is `cactus`, and the
API lives at `/api/cactus`. Customers never see these.

> New owner? Start with **[HANDOVER.md](HANDOVER.md)**. It lists the steps to bring the
> project, its secrets and its accounts under your control.

## Quick start

```powershell
npm run setup
```
```powershell
npm run dev
```

`setup` is needed once per computer. `dev` starts the database, the backend and the website
together; open the website address it prints (http://localhost:5173 unless you changed
`WEB_PORT`). Both read everything from **`backend/.env`**.

## One settings file: `backend/.env`

Every setting lives in `backend/.env`: ports, database, secrets, prices, payments. The
backend, the website, the database scripts and the mobile app's dev command all read it.
**Change a value, restart `npm run dev`, and everything follows.** You never need to edit
code to change a port or a price rule.

`backend/.env` is private and never uploaded (git ignores it). `backend/.env.example` is the
template with an explanation of every line; `npm run setup` copies it for you the first time.

### Ports & addresses

| Setting | Default | Used by |
|---------|---------|---------|
| `PORT` | `3000` | The backend (Express API). The website forwards `/api/*` here, and the mobile app's dev command connects here. |
| `WEB_PORT` | `5173` | The website (Next.js) on your computer: `npm run dev` / `npm start` serve it at `http://localhost:<WEB_PORT>`. |
| `LOCAL_DB_PORT` | `5433` | The private database (`db:init` / `db:start`). `POSTGRES_URL` must use the same port. |
| `FRONTEND_URL` | empty | Extra sites allowed to call the API directly: the live website's address, or the mobile app's browser preview (`http://localhost:8081`). |
| `NODE_ENV` | `development` | Set to `production` on the live server. |

### Database & security

| Setting | Required | What it is |
|---------|----------|------------|
| `POSTGRES_URL` | yes | Database address, e.g. `postgresql://postgres:<password>@localhost:5433/cactusmart`. Written for you by `db:init`. |
| `JWT_SECRET` | yes (production) | Signs login tokens. Generated by `npm run setup`. The server refuses to start in production without it. Changing it logs everyone out. |

### Shop

| Setting | Default | What it is |
|---------|---------|------------|
| `SHIPPING_FREE_FROM` | `999` | Free shipping at or above this subtotal (₹) |
| `SHIPPING_FEE` | `99` | Shipping fee below that (₹) |
| `TAX_RATE` | `0` | Fraction, e.g. `0.05` = 5%. `0` hides the tax line. Ask your accountant about GST. |
| `UPI_ID` | empty | Your UPI ID (name@bank) for manual UPI payments, shown in the mobile app |
| `NURSERY_LAT`, `NURSERY_LNG` | empty | The nursery's map position (Google Maps → right-click → copy the numbers). Empty = no distance check. |
| `DELIVERY_RADIUS_KM` | `40` | Orders are accepted only within this distance of the nursery |
| `WHATSAPP_NUMBER` | empty | Nursery WhatsApp number with country code, digits only (e.g. `919876543210`) |
| `ADMIN_NOTIFY_EMAIL` | admin accounts | Who gets an email for every new order (comma-separated) |
| `SHOP_TIMEZONE` | `Asia/Kolkata` | Time zone for "orders today" |

The website and the app read these from the backend (`GET /api/config`), so they always
match what the server charges.

### Payments, images, notifications (optional)

| Setting | What it is |
|---------|------------|
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay API keys. Without them checkout shows "payments not set up". |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies Razorpay webhook calls (needed once the site is online) |
| `BLOB_READ_WRITE_TOKEN` | Store uploaded photos in Vercel Blob instead of `backend/public/images` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Sign-up codes, back-in-stock alerts, new-order and delivery emails, payment approved/rejected emails. **Needed online**: without it nobody can sign up with Gmail + password. Locally the sign-up code is printed in the backend's terminal. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google". See [Sign in with Google](#sign-in-with-google). Without them the button is hidden. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | Payment approved/rejected SMS |

When everything is online, put the same settings in your hosting provider's environment
variables instead of a file. The website's host also needs `BACKEND_URL`, your backend's
public `https://` address. Locally that's worked out from `PORT` automatically.

## Brand

| Colour | Hex | Tailwind name | Used for |
|--------|-----|---------------|----------|
| Village Orange (from the logo) | `#B4532A` | `forest-600` | Top bar, sidebar, main headings, primary buttons |
| Brick Red | `#C24A35` | `terracotta-500` | Buy Now and Pay buttons, badges, prices |
| Warm Cream | `#FFF4EA` | `mint` | Page background |
| Soft Alabaster | `#FBF8F2` | `alabaster` | Round badge behind the logo |
| Peach Tint | `#FBEDE3` | `sage` | Product cards, category banners |

The full shades (`forest-50` … `forest-950`, `terracotta-50` … `terracotta-950`) are in
`frontend/tailwind.config.ts`. The mobile app uses the same colours (`src/lib/theme.ts`).

Logo files are in `frontend/public/brand/`: `amargram-mark.png` (village house and vegetable
basket, transparent background) and `amargram-logo.png` (mark + "AMAR GRAM / আমার গ্রাম"). The browser-tab icons are
`frontend/src/app/favicon.ico`, `icon.png` and `apple-icon.png`.

## Tech stack

| Part      | Technology |
|-----------|------------|
| Website   | **Next.js 16** (App Router) · React 19 · TypeScript · Tailwind CSS 3 |
| Backend   | **Node.js 20+ · Express 4** (ES modules) |
| Database  | **PostgreSQL** 14+ (UTF-8) |
| Auth      | bcryptjs password hashes + JWT in an httpOnly cookie |
| Payments  | **Razorpay** Orders API + Checkout (server-verified signatures and webhook) |
| Images    | Vercel Blob (optional; falls back to local disk) |
| Email/SMS | Nodemailer (SMTP) / Twilio REST API (both optional) |

## How the pieces connect

```
Browser ──▶ Website (Next.js)  :WEB_PORT ──(forwards /api/* and /images/*)──▶ Backend (Express) :PORT ──▶ PostgreSQL :LOCAL_DB_PORT
Mobile app ─────────────────────────────────────────────────────────────────▶ Backend (Express) :PORT
```

The browser only talks to the website. `frontend/next.config.mjs` forwards `/api/*` and
`/images/*` to the backend, so the login cookie stays first-party and no CORS setup is needed.

## Project structure

```
PoojaNew/
├── package.json                npm run dev / setup / db:* / make-admin (run from this folder)
├── scripts/                    dev.mjs (start everything), setup.mjs (first-time setup)
├── backend/                    Node.js + Express API
│   ├── .env                    ← ALL settings (private, not in git)
│   ├── .env.example            Template explaining every setting
│   ├── server.js               Catalogue, cart, orders, payments, uploads, login
│   ├── accounts.js             Gmail + email-code sign-up, Google sign-in
│   ├── stock.js                Out of Stock switch, Notify me, back-in-stock emails
│   ├── fulfilment.js           Tracking, admin orders, delivery staff, 40 km check
│   ├── geo.js                  Distance + address lookup (OpenStreetMap)
│   ├── live.js                 Live updates to open pages (Server-Sent Events)
│   ├── notify.js               All emails (and optional SMS)
│   └── scripts/                setup-db.js, localdb.js (private database), make-admin.js
├── frontend/                   Next.js website
│   ├── next.config.mjs         Forwards /api to the backend + legacy URL redirects
│   ├── public/brand/           Logo files
│   ├── scripts/                next.mjs + ports.mjs: start Next.js on WEB_PORT from backend/.env
│   └── src/
│       ├── app/                Routes: each folder is a URL (app/home/page.tsx → /home)
│       ├── views/              The page components (client-side React)
│       ├── components/         Reusable UI (cards, sidebar, header, modals…)
│       ├── context/            App-wide state (auth, cart, theme, toasts)
│       └── hooks/ services/ types/ utils/
├── database/                   SQL schema + migrations (applied in order by setup-db)
├── .localdb/                   The private database's data (not in git)
└── docs/                       Reference designs only (an ASP.NET version). Not used at runtime.
```

## Setting up, step by step

Prerequisites: **Node.js 20.9+** and **PostgreSQL 14+** (the programs; you don't need to know
its password).

`npm run setup` does all of the following. Run the pieces by hand only if you want control
over each step.

1. **Settings.** If `backend/.env` doesn't exist, it's copied from `backend/.env.example`, and
   an empty `JWT_SECRET` is filled with a strong random value.
2. **Packages.** `npm --prefix backend install` and `npm --prefix frontend install`.
3. **Database server.** Pick one:
   - **Private database (default, no admin rights needed).** `npm --prefix backend run db:init`
     creates a PostgreSQL server just for Amar Gram in `.localdb/` on `LOCAL_DB_PORT`, and
     writes its generated password into `POSTGRES_URL`. It isn't a Windows service, so
     `npm run dev` starts it for you (or use `npm run db:start`).
   - **Your own PostgreSQL** (system service or hosted). Put its address in `POSTGRES_URL`
     before running setup, and setup leaves it alone.
4. **Tables.** `npm --prefix backend run setup-db` creates the database (UTF-8) and applies
   every migration once, including the demo catalogue (22 products in the five categories,
   without photos: add real photos from the Admin dashboard). Run it again whenever a new migration file is added; it only
   applies what's new.
5. **Make yourself admin.** Start the site, register an account, then:
   ```powershell
   npm run make-admin -- you@example.com
   ```

## Scripts

Run these from the `PoojaNew` folder:

| Command | What it does |
|---------|--------------|
| `npm run dev` | Database + backend + website together in one window. Ctrl+C stops the backend and website. |
| `npm run setup` | First-time setup: settings file, packages, private database, tables |
| `npm run db:start` / `npm run db:stop` / `npm run db:status` | The private database |
| `npm run setup-db` | Apply any new database migrations |
| `npm run make-admin -- <email>` | Make a user admin (`npm --prefix backend run make-admin -- <email> --revoke` to undo) |
| `npm run build` | Production build of the website |

Inside `frontend`: `npm run dev`, `npm run build`, `npm start` (all use `WEB_PORT`) and
`npm run typecheck`. Inside `backend`: `npm run dev` (auto-restarts on code changes) and
`npm start`.

## API overview

| Access | Endpoints |
|--------|-----------|
| Public | `GET /api/ping` · `GET /api/config` (currency, shipping, tax, UPI ID, public Razorpay key) · `POST /api/payments/razorpay/webhook` (signature-checked) · `GET /api/categories` · `GET /api/cactus` · `GET /api/cactus/:id` · `GET /api/ads/slides` · `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` |
| Sign-in | `POST /api/auth/register` (emails a code) · `POST /api/auth/register/verify` · `POST /api/auth/register/resend` · `GET /api/auth/google/start` · `GET /api/auth/google/callback` · `POST /api/auth/google/exchange` (app) |
| Logged in | `GET /api/auth/me` · `GET /api/auth/my-orders` · `/api/cart` (GET, POST, PUT, DELETE) · `POST /api/orders` · `GET /api/orders` · `GET /api/orders/:id` (own orders only) · `GET /api/orders/:id/tracking` (only the customer who ordered) · `POST /api/orders/:id/pay` · `POST /api/payments/razorpay/verify` · `POST /api/delivery/check` · `GET/POST/DELETE /api/cactus/:id/notify-me` · `GET /api/events` (live updates) |
| Delivery staff | `GET /api/delivery/orders` · `POST /api/delivery/orders/:id/delivered` |
| Admin | `POST/PUT/DELETE /api/cactus` · `POST /api/admin/cactus/:id/stock` · `POST /api/admin/cactus/:id/notify-subscribers` · `GET /api/admin/stock-alerts` · `GET /api/admin/orders` · `PATCH /api/admin/orders/:id` · `GET/POST/DELETE /api/admin/delivery-people` · `GET /api/admin/stats` · `GET /api/admin/pending-payments` · `GET /api/admin/payment-audit/:orderId` · `POST /api/admin/verify-payment` · `GET /api/debug/images` |

Security rules the API enforces:
- Admin routes check the user's role **in the database** on every request.
- Order prices, shipping and tax are **computed on the server** from database prices.
  Anything price-related sent by the browser is ignored.
- An order is marked **paid only** after Razorpay's payment signature checks out
  (`/verify`) or Razorpay's signed webhook confirms it. The browser can't mark an order paid.
- Manual UPI orders (`paymentMethod: "googlepay"` + UTR, used by the mobile app) stay
  `pending_verification` until an admin approves or rejects them. Every decision is
  written to `payment_audit`.

## Orders, delivery and tracking

- **How the admin sees orders.** The Admin Dashboard has an **Orders** section: tiles count
  orders placed *today*, Google Pay orders waiting for a *payment check*, paid orders *to
  deliver*, *delivered*, *not paid* (Razorpay window closed) and *all*. Click a tile to filter,
  click an order to open it. It updates by itself when an order comes in (with a 🛎️ pop-up),
  and the shop also gets an email for every new order (`ADMIN_NOTIFY_EMAIL`, needs SMTP).
- **Stages.** For a paid order the admin picks the stage: Order Confirmed → Nursery Quality
  Check → Safely Packed → Out for Delivery (or Ready for Pickup) → Delivered. Plant Care Tips
  unlock for the customer once it's delivered. The admin also sets the **estimated delivery
  date** and the **delivery person** at any time.
- **Delivery staff.** Add people under **Delivery Staff** (name, email, mobile). Customers see
  only the name and mobile, never the email. The person signs in with that email (Google, or
  Gmail + password) and gets **My Deliveries**, with the address, phone, products, a Maps link
  and **Mark as Delivered**. They also get an email when an order is assigned to them.
- **Live updates.** The website keeps one connection open (`GET /api/events`), so the
  customer's tracking page and the admin page change the moment something happens. The app
  refreshes those screens every few seconds.
- **40 km rule.** Checkout finds the address on the map (PIN code first, then the street) or
  uses the customer's current location, and refuses addresses further than
  `DELIVERY_RADIUS_KM` from `NURSERY_LAT`/`NURSERY_LNG`. The server checks again when the
  order is placed. Distances are straight-line ("as the crow flies").
- **Cancelling.** Customers can cancel from My Orders or the tracking page while the order is
  Pending, Confirmed, in Quality Check or Packed. A cancelled order can't be paid, approved,
  changed or delivered, it moves to the **Cancelled** tile, and the shop gets an email. Paid
  orders are not refunded (all products are non-refundable); state this in your Terms /
  Refund policy page too.
- **Out of stock.** The Stock switch in the inventory table marks a product Out of Stock:
  customers see a badge and **Notify me** instead of Buy, and it can't be added to the cart or
  ordered. Switching it back to In Stock emails everyone waiting; **🔔 Notify** sends it again.

## Sign in with Google

The website and the app share one Google "OAuth client". Create it once:

1. Open [console.cloud.google.com](https://console.cloud.google.com), sign in with the shop's
   Google account and create a project (e.g. *Pushpayan*).
2. Go to **Google Auth Platform** (APIs & Services → OAuth consent screen) → **Get started**.
   App name *Pushpayan Nursery*, your support email, audience **External**, then finish.
3. **Clients → Create client** → type **Web application**, name *Pushpayan website*.
4. Under **Authorized redirect URIs** add, exactly:
   - `http://localhost:5173/api/auth/google/callback` (on your computer; use your `WEB_PORT`)
   - `https://<your-website>/api/auth/google/callback` once it's online
     (e.g. `https://pushpayan.vercel.app/api/auth/google/callback`)
5. **Create**, then copy the **Client ID** and **Client secret** into `backend/.env` as
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (and into Render when hosted). Restart
   `npm run dev`. The backend prints `🔐 Google sign-in → ON (callback …)`; that callback must
   match one of the redirect URIs exactly.
6. Under **Audience**, the app starts in *Testing*: only the test users you list can sign in.
   Add your own Gmail to try it, then press **Publish app** so every customer can use it
   (name, email and profile picture need no Google review).

If Google says *"The OAuth client was not found"* or *invalid_client*, the Client ID is wrong
or missing. *"redirect_uri_mismatch"* means step 4 doesn't match the printed callback.

The mobile app signs in through the website's address, so its Google button works once the
website is online over `https://` (Google doesn't accept Wi-Fi addresses like
`http://192.168.x.x`).

## Payments with Razorpay

**How it works**

1. The customer clicks **Pay**. The server saves the order as `awaiting_payment` and
   creates a Razorpay order for the amount *it* calculated.
2. Razorpay's own secure window opens (UPI / Google Pay, cards, netbanking, wallets).
   Card numbers and UPI PINs never touch Amar Gram.
3. On success, the server checks Razorpay's signature and marks the order `paid`.
4. If the customer closes the window, the order stays unpaid and they can finish later
   with **Pay now** on the order page or in My Orders. No duplicate order is created.
5. The **webhook** is a safety net: if the browser closes right after paying, Razorpay
   tells the server directly.

**Set it up (test mode first)**

1. Sign up at razorpay.com and switch the dashboard to **Test Mode**.
2. Go to **Account & Settings → API Keys → Generate Key**, then put both values in
   `backend/.env` as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Restart `npm run dev`; the
   backend should print `💳 Razorpay → ON (test keys)`.
3. Place an order and pay with Razorpay's test cards or test UPI IDs (listed in
   Razorpay's docs under *Test Card Details* / *Test UPI*).
4. **Webhook** (needed once the site is online; Razorpay can't reach your computer):
   go to **Account & Settings → Webhooks → Add New Webhook**.
   - URL: `https://<your-backend>/api/payments/razorpay/webhook`
   - Events: `payment.captured`, `order.paid`
   - Choose a secret and put the same value in `RAZORPAY_WEBHOOK_SECRET`.
5. Keep **automatic capture** on (Razorpay's default), so successful payments are captured.

**Going live:** complete Razorpay's KYC, then generate **live** keys (`rzp_live_…`). Put them
only in your production server's environment, and add a separate live-mode webhook.
# Amar-Gram
