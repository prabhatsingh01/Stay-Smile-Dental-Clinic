# Deploying Stay Smile Dental Care on Vercel (with GitHub)

The project is deployed as **two Vercel projects from one GitHub repository**:

| Vercel project | Root Directory | What it is | Example address |
| --- | --- | --- | --- |
| `staysmile-api` | `server` | Express API (runs as a Vercel Function) | `https://staysmile-api.vercel.app` |
| `staysmile` | `client` | The website and admin panel (Vite, static) | `https://staysmile.vercel.app` |

The website forwards every `/api/...` request to the API project (see `client/vercel.json`), so the browser
only ever talks to one address and the login cookie keeps working.

> **Plan:** Vercel's free Hobby plan is for personal, non‑commercial use. A clinic website is commercial,
> so use the **Pro** plan for the real site.

---

## Step 1: Put the code on GitHub

1. Sign in at https://github.com and create a **new private repository** (for example `stay-smile-dental`).
   Do not add a README, .gitignore or licence; the project already has them.
2. In PowerShell, in `C:\Users\user\Desktop\Dental`, run these one at a time
   (replace `YOUR-USERNAME`):

```powershell
git add .
git commit -m "Stay Smile Dental Care website and clinic system"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/stay-smile-dental.git
git push -u origin main
```

`server/.env` (passwords, database, Gmail) is in `.gitignore` and is **not** uploaded. Keep it that way.

---

## Step 2: Deploy the API (`server`)

1. Go to https://vercel.com/new and sign in **with GitHub**. Allow Vercel to access the new repository.
2. Import the repository and set:
   - **Project Name:** `staysmile-api`
   - **Root Directory:** `server` (press *Edit* next to it)
   - **Framework Preset:** Express (detected automatically). Leave build settings as they are.
3. Open **Environment Variables** and add these. Most values can be copied from your `server/.env`
   (Vercel also lets you paste the whole `.env` text in one go; then delete `PORT`, `ADMIN_PASSWORD` and any test lines):

| Name | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Your Neon connection string (same as in `server/.env`) |
| `JWT_SECRET` | Same as in `server/.env` (at least 32 characters) |
| `CLINIC_TIMEZONE` | `Asia/Kolkata` |
| `CLIENT_ORIGIN` | The website address from Step 3, e.g. `https://staysmile.vercel.app` |
| `APP_URL` | The same website address (used in password‑reset emails) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` | Same as in `server/.env` (Gmail + App Password) |
| `CRON_SECRET` | Any long random text (protects the nightly notifications job) |
| `SMS_PROVIDER` and its keys | Only if you use SMS; otherwise `log` |
| `SESSION_HOURS`, `REMEMBER_ME_DAYS` | Optional. Sign-in length without / with **Remember me** (defaults 12 hours and 30 days) |
| `GOOGLE_PLACES_API_KEY`, `GOOGLE_PLACE_ID` | Optional. Turns on the live Google rating (see *Google rating* below) |

   If you don't know the website address yet, use `https://staysmile.vercel.app` and fix it in Step 4.
4. Press **Deploy**. When it finishes, open `https://staysmile-api.vercel.app/api/health`.
   You should see `{"ok":true,"database":"postgres"}`.

If Vercel gives the API a different address (the name was taken), open `client/vercel.json`, replace
`https://staysmile-api.vercel.app` (two places) with your API address, then commit and push:

```powershell
git commit -am "Point website at the API address"
```

```powershell
git push
```

---

## Step 3: Deploy the website (`client`)

1. Go to https://vercel.com/new again and import **the same repository** a second time.
2. Set:
   - **Project Name:** `staysmile`
   - **Root Directory:** `client`
   - **Framework Preset:** Vite (detected automatically). Build command `npm run build`, output `dist`.
   - Optional: `VITE_SITE_URL` = the website address (e.g. `https://staysmile.vercel.app`, or your own domain). It is used for canonical links, the sitemap and social previews. Without it `https://staysmile.vercel.app` is used.
3. Press **Deploy**, then open the address Vercel shows (for example `https://staysmile.vercel.app`).

---

## Step 4: Connect the two

1. If the website address differs from what you entered in Step 2, open the **staysmile-api** project →
   **Settings → Environment Variables**, update `CLIENT_ORIGIN` and `APP_URL`, then
   **Deployments → ⋯ → Redeploy**.
2. Check everything on the live site:
   - Website pages load; booking an appointment works.
   - `/admin/login` → sign in with the admin email `drvandanamishra24@gmail.com`.
   - Open an invoice → **Download PDF** (the logo should show) → **Send Invoice via Email**.
   - **Forgot password?** sends a link to the account's email that opens on the live site.

---

## Step 5 (optional): Your own domain

In the **staysmile** (website) project: **Settings → Domains → Add**, for example `www.staysmiledentalcare.com`,
and add the DNS records Vercel shows at your domain provider. Then update `CLIENT_ORIGIN` and `APP_URL`
in the API project to the new domain and redeploy it.

---

## How updates work after this

Every `git push` to `main` redeploys both projects automatically. Pushes to other branches create preview
deployments.

## Notes specific to this project on Vercel

- **Notifications** (tomorrow's appointments, overdue follow‑ups, payment reminders) are created whenever
  staff open the admin panel (at most every 10 minutes) and by a nightly job at 00:05 India time
  (`server/vercel.json`). The always‑on 10‑minute timer only runs on a normal server (`npm start`).
- **Images:** the website's photos are kept in the project at `server/uploads/site/` and are copied into the website when it is built, so Vercel serves them directly. No Cloudinary account is needed.
- **Photos uploaded later from the admin panel** (gallery, doctor photo) are saved in `server/uploads/` on a normal server. Vercel cannot save files, so there they are stored in the database instead and shown from `/uploads/db/...`. Nothing to set up.
- **Database:** Vercel must use `DATABASE_URL` (Neon). The built‑in development database is never used in production.
- The first request after a quiet period can take a few seconds (the function starts and checks the database).

- **Page addresses:** the website is built as one HTML file per page (`/about`, `/treatments/dental-implants`, ...) with its own title, description and structured data, plus `sitemap.xml` and `robots.txt`. `client/vercel.json` (`cleanUrls`) serves them without `.html`; any other address falls back to `app.html`.
- **Database changes** are added automatically (and only ever added, never removed) the first time the API starts after an update.

## Google rating (optional)

The website shows the clinic's Google rating and review count. Until this is set up it shows the rating typed in **Backup & Settings → Clinic info**.

1. In Google Cloud Console create (or pick) a project with billing enabled, then enable **Places API (New)**.
2. **APIs & Services → Credentials → Create credentials → API key.** Restrict it: *API restrictions* → **Places API (New)** only. Do not add a website restriction (the key is used by the server, never by the browser).
3. Find the clinic's **Place ID** with Google's Place ID finder: https://developers.google.com/maps/documentation/places/web-service/place-id
4. In the **staysmile-api** project add `GOOGLE_PLACES_API_KEY` and `GOOGLE_PLACE_ID` (optionally `GOOGLE_RATING_CACHE_HOURS`, default 12), then redeploy.
5. In **Backup & Settings → Clinic info → Google rating** press **Refresh now**. It should say *Live from Google*.

The rating is fetched at most every 12 hours (and by the nightly job), so cost stays at roughly 60 to 90 requests a month. Rating and review count are billed by Google as *Place Details Enterprise*; check current pricing and free usage at https://developers.google.com/maps/billing-and-pricing/pricing. If Google cannot be reached, the last good value keeps showing.

## Sign-in and sessions

- Admin and staff each have their own sign-in page (`/admin/login`, `/staff/login`) with **Forgot Password?** links. Reset links expire after 20 minutes and work once.
- Every sign-in is recorded in **Backup & Settings → Login sessions** (user, role, sign-in and sign-out time, last activity, device). An admin can end any session there. Passwords and tokens are never stored.
- **View website (signs out)** in the dashboard signs that user out. Switching browser tabs never signs anyone out.
