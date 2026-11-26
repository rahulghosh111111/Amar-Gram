# Putting Pushpayan online

| Part | Service | Cost |
|------|---------|------|
| Database (PostgreSQL) | **Neon** | Free |
| Backend (Express API) | **Render** (`render.yaml` in this repo) | Free (sleeps after 15 min idle) |
| Website (Next.js) | **Vercel** | Free |
| Product photos uploaded by admins | **Vercel Blob** | Free tier |

Sign up for each with **Continue with GitHub** (or Google) so they can read this repo.

## 1. Database: Neon
1. Go to https://neon.tech and create a project named `pushpayan`. Choose the region
   **AWS Asia Pacific (Singapore)**, the same as the backend.
2. On the project dashboard, click **Connect** and copy the connection string. It looks like
   `postgresql://user:password@ep-….ap-southeast-1.aws.neon.tech/neondb?sslmode=require`.
   Treat it like a password.

## 2. Backend: Render
1. Go to https://render.com → **New → Blueprint** → pick the `MyWebsite.com` repo.
2. Render reads `render.yaml` and asks for values:
   - `POSTGRES_URL`: paste the Neon connection string (**required**).
   - `FRONTEND_URL`: leave empty for now. You fill it in after step 3.
   - `SMTP_USER` and `SMTP_PASS`: the shop's Gmail address and a Gmail **App Password** (not
     the normal password). **Set these before going live.** Without them, signing up with
     email fails because the 6-digit code can't be sent. Back-in-stock and new-order emails
     need them too. Google sign-in works without them.
   - `UPI_ID`, `RAZORPAY_*` and `BLOB_READ_WRITE_TOKEN`: optional; leave empty or fill in.
   - `NURSERY_LAT`/`NURSERY_LNG` (turns on the 40 km delivery check), `WHATSAPP_NUMBER`,
     `ADMIN_NOTIFY_EMAIL` and `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`: optional; see the
     README.
3. Click **Apply**. The first build installs packages and creates all tables in Neon
   (`npm run setup-db`). When it says **Live**, open
   `https://<your-service>.onrender.com/api/ping`. You should see `{"ok":true,…}`.
4. Copy that backend address, e.g. `https://pushpayan-api.onrender.com`.

## 3. Website: Vercel
1. Go to https://vercel.com → **Add New → Project** → import the `MyWebsite.com` repo.
2. Set **Root Directory** to `frontend` (Framework: Next.js is detected).
3. Under **Environment Variables**, add `BACKEND_URL` = your Render address from step 2
   (no trailing slash).
4. Click **Deploy**. When it's done you get an address like `https://pushpayan.vercel.app`.
5. Back in Render → your service → **Environment**: set `FRONTEND_URL` to that address,
   then save. Render restarts by itself. Email links and Google sign-in use this address.
6. Using Google sign-in? In Google Cloud Console → your OAuth client → **Authorized redirect
   URIs**, add `https://<your-site>.vercel.app/api/auth/google/callback` (your Vercel address
   from step 4). The README section "Sign in with Google" has the full setup.

## 4. Photos that survive restarts (recommended)
Render's free disk is wiped on every restart, so photos uploaded through the admin page
would disappear. In Vercel → **Storage → Create → Blob**, create a store, open **.env.local**,
copy `BLOB_READ_WRITE_TOKEN`, and add it in Render → Environment.

## 5. Make yourself admin on the online database
Register on the live website, then run this in PowerShell 7 from the `PoojaNew` folder, with
your own email in place of `you@example.com`. It asks for the Neon connection string without
showing it, uses it for this one command only, and then forgets it. Your `backend/.env` is not
changed.
```powershell
$env:POSTGRES_URL = Read-Host -MaskInput 'Neon connection string'; npm --prefix backend run make-admin -- you@example.com; Remove-Item Env:POSTGRES_URL
```

## 6. Mobile app
In the app, open **Profile → Server** and enter the Render address. The app then works on
mobile data. Or rebuild the APK with that address built in (`EXPO_PUBLIC_API_URL` in the
app's `eas.json`). Google sign-in in the app goes through the website's `https://` address,
so it only works once the website is online.

## Good to know
- **Free Render sleeps** after 15 minutes without visitors. The first visit afterwards takes
  about a minute: the website may show an error once, and the app shows the offline bar and
  then recovers by itself. Render's **Starter** plan (~$7/month) keeps it always on.
- **Pushing to GitHub redeploys** the backend (Render) and the website (Vercel) automatically.
- **Secrets live only in the dashboards** (Render, Vercel), never in the repo.
