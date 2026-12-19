# Stay Smile Dental Care: Update 3 report (19 Dec 2026)

Everything below has been built and tested. It has not been committed or deployed yet. The live site changes once you push to GitHub and Vercel redeploys.

## What was done

### Website
- **Phone numbers swapped everywhere.** 95554 05839 now comes first and 080765 36165 second: header, footer, contact page, call buttons, structured data, invoices and PDFs. Tap-to-call links still work. The live database has already been updated.
- **Automatic Google rating.** The server fetches the rating and review count from Google Places API (New), caches them for 12 hours and keeps showing the last good value if Google can't be reached. The key stays on the server. Until a key is added, the site shows the rating saved in Settings. Setup steps are in DEPLOY-VERCEL.md under *Google rating*, and the admin can check and refresh it from **Settings → Clinic info**.
- **SEO.**
  - Every page has its own title, description, canonical link, Open Graph and Twitter tags, and exactly one H1.
  - Structured data: Dentist schema covering Mayur Vihar Phase III (NAP, hours, services, doctor), plus breadcrumbs, the doctor's profile and treatment pages.
  - Each page is prerendered as its own HTML file, so Google sees the content without running JavaScript.
  - The build generates `sitemap.xml` and `robots.txt`.
  - Every image has alt text.
- **Performance.**
  - Photos are now WebP, about 65% smaller, with mobile sizes.
  - Images lazy-load and have fixed sizes.
  - Inner pages load on demand.
  - The 464 kB charts bundle no longer loads on the public site. Public JS is now 114 kB gzipped.
  - Long browser caching for assets and photos.

### Sign-in (admin and staff)
- Eye icon to show or hide the password.
- **Forgot Password?** on both login pages. Links are emailed, expire after 20 minutes and work once. The message is the same whether or not the email exists.
- **Remember me**: 30 days if ticked. If not, you're signed out when the browser closes or after 12 hours. Both durations can be changed with environment variables. Nothing is stored in localStorage.
- Each sign-in gets its own JWT (user id, role, issued and expiry times) inside a secure httpOnly cookie. Every request checks it against a server-side session record.
- **Settings → Login sessions** lists every session (user, role, sign-in and sign-out time, last activity, device, status). An admin can end any session. Passwords and tokens are never stored.
- **"View website (signs out)"** signs out only that user. Switching tabs or windows never signs anyone out.
- Signing out never changes the password. A password change or reset ends that user's other sessions.
- Login rate limits: 20 attempts per IP and 8 failures per account, each per 15 minutes.

### Clinic
- **Check-up** has been added as a treatment. It works in the treatment dropdown, on bills and invoices, and in reports.
- **Admin email.** drvandanamishra24@gmail.com is now the admin sign-in email on the live database and the clinic's reply-to address. The staff account "Prabhat" and the SMTP settings were not touched.

### Billing and payments
- Bills have three sections, each with the columns Treatment/Expense/Medicines | Description | Quantity | Rate/Unit | Total.
- How totals work:
  - Each line is quantity × rate.
  - Each section has its own subtotal.
  - The section subtotals add up to the grand subtotal.
  - Final amount = grand subtotal − discount.
- **Discount** can be a fixed ₹ amount or a percentage. Admin and staff can apply it on new bills, and on existing bills with **Change discount**. The server checks it: it rejects negative amounts, percentages over 100%, and fixed discounts larger than the bill or that would bring the total below what has already been paid. It is saved in the database. Example: 2000 with 10% off gives 200 off and 1800 payable.
- The invoice page, PDF, print and email all show the sections, the subtotals, the discount type and the final amount, with the same branding.
- Old invoices still open and add up exactly as before.

## Testing
- **Automated tests: 37 of 37 pass.** That is 14 new tests (sessions, Remember me, portal separation, forged tokens, logout, rate limits, Check-up bill, % and fixed discounts, the 2000 → 1800 example, invalid values, old invoices, PDF, rating fallback, password change) plus all the earlier ones.
- **Browser testing** was done on a separate test database, never the clinic's, at 1920, 1366, 768, 430 and 375 px. It covered:
  - creating a bill with Check-up, an expense and a medicine at 10% off: 5,150 → 4,635;
  - changing the discount to ₹635 fixed;
  - recording a partial payment;
  - the guard against over-discounting;
  - the PDF;
  - staff sign-in;
  - View website sign-out, for both admin and staff;
  - tab switching.

  No page scrolls sideways at any of these widths.
- Four layout problems turned up and were fixed:
  - the dashboard was 16 px too wide on phones;
  - invoice tables had uneven columns;
  - number headers weren't right-aligned;
  - "View website" opened the login page instead of the website.

## Files
- **New:**
  - `server/src/services/sessions.js`
  - `server/src/services/googleRating.js`
  - `server/test/update3.test.mjs`
  - `client/src/seo/meta.js`
  - `client/scripts/prerender.mjs`
  - 32 WebP images in `server/uploads/site/` (the original JPGs are kept)
- **Changed, server:**
  - `config.js`, `createApp.js`
  - `db/schema.sql`
  - `middleware/index.js`
  - `routes/auth.js`, `routes/invoices.js`, `routes/admin.js`, `routes/public.js`
  - `services/settings.js`, `services/pdf.js`, `services/queries.js`, `services/email.js`
  - `test/update2.test.mjs`
  - `.env.example`
- **Changed, client:**
  - `index.html`, `main.jsx`, `App.jsx`, `index.css`
  - `data/content.js`
  - `context/AuthContext.jsx`, `context/SettingsContext.jsx`
  - site `ui.jsx`, `Layout.jsx`, `Sections.jsx`
  - pages `Home.jsx`, `Pages.jsx`
  - admin `ui.jsx`, `AdminLayout.jsx`
  - admin pages `Login.jsx`, `PasswordReset.jsx`, `Billing.jsx`, `Settings.jsx`, `Dashboard.jsx`
  - `vite.config.js`, `vercel.json`, `package.json`
- **Removed:** `client/public/robots.txt`. It is now generated by the build.
- **Docs:** `DEPLOY-VERCEL.md`, `server/.env.example`
- **New dependencies:** none.

## Database changes (all additive, already applied to the live database)
- New table `auth_sessions`.
- New column `password_resets.portal`.
- New columns `invoices.discount_type` and `invoices.discount_value`, with a check constraint on the type.
- One-time swap of the order of the two clinic phone numbers.

The two existing invoices, both patients and both users were checked afterwards and are unchanged.

## Environment variables (all optional)
- API project:
  - `SESSION_HOURS` (default 12)
  - `REMEMBER_ME_DAYS` (default 30)
  - `GOOGLE_PLACES_API_KEY`
  - `GOOGLE_PLACE_ID`
  - `GOOGLE_RATING_CACHE_HOURS` (default 12)
- Website project: `VITE_SITE_URL`. Set it if you use your own domain.

## What you need to do
1. Commit and push to GitHub when you're happy, and Vercel redeploys. Until then the live site runs the old code. It still works with the updated database and already shows the swapped numbers.
2. Sign in at `/admin/login` with **drvandanamishra24@gmail.com**. The password hasn't changed. If you don't remember it, use **Forgot Password?**: the link goes to that inbox.
3. Optional: set up the Google rating (DEPLOY-VERCEL.md → *Google rating*). Google bills the rating fields as Place Details Enterprise. At about 60 to 90 calls a month this normally stays within the free usage, but check Google's current pricing.
4. Once deployed, submit `https://<your-site>/sitemap.xml` in Google Search Console.

## Known limits
- Without a Google key, the rating shown is the one typed in Settings.
- The admin bundle (charts and admin pages) is about 670 kB. It only loads after sign-in.
