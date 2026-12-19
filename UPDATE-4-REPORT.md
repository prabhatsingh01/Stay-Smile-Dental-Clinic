# Update 4 – Security, password fields, invoice signature, phone/address, billing, Contact Us enquiries

Date: 19 Dec 2026. Nothing has been committed to git.

## Summary

| # | Item | Status |
|---|------|--------|
| 0 | Admin and staff portal security, site speed | Done (see "Security" and "Speed") |
| 1 | Password hidden by default with an eye toggle | Done, tested in the browser |
| 2 | Signature space above "Dr. Bandana Kumari" (stamp box removed on request) | Done, checked in the generated PDF |
| 3 | 9555405839 changed to `09555405839` everywhere | Done, live database migrated |
| 4 | "Gharoli" removed from the address everywhere | Done, live database migrated |
| 5 | Billing names and descriptions persist and wrap | Done, root cause fixed |
| 6 | Contact Us enquiry system | Done (it extends the existing contact_messages table; no duplicate system was created) |
| 7 | Responsive at 1920 / 1366 / 768 / 430 / 375 px | Checked |
| 8 | Tests | 49 of 49 automated server tests pass, plus browser checks |

## Root causes and fixes

**1. Password visibility.** `PasswordInput` was a controlled input. React writes a controlled input's value into the `value` HTML attribute, so the typed password showed up in the page's DOM/HTML. It is now uncontrolled, with a stable initial `defaultValue`.
- The field is always `type="password"` on load, and the eye button toggles it.
- It goes back to hidden when the form is submitted, when the tab is hidden, and on pagehide.
- Checked: the attribute stays empty, the password is not in the HTML, and the field is hidden and empty after a refresh or logout.
- Auth itself is unchanged: an httpOnly JWT cookie plus server-side sessions.

**2. Invoice signature block.** `server/src/services/pdf.js` now draws a compact signature block on the invoice. The stamp box was removed at your request.
- The block sits on the right, directly below the "Payments received" details (or below the totals when there are no payments yet). It has a short gap for the handwritten signature, a line captioned "Doctor’s signature", then **Dr. Bandana Kumari** (or the invoice's dentist) and the clinic name.
- The block is never split: if it doesn't fit above the footer, it moves to the next page as a whole.
- Receipts get the same compact block at the bottom.
- No signature image is fabricated. Print uses the same PDF.

**3 and 4. Phone and address.** The number was hard-coded in the defaults and fallbacks, the SEO data and prerendered pages, and saved in the settings table.
- Code: the defaults are now `09555405839`, stored as a string.
- Database: a one-time migration (`migrateUpdate4Contact`, marker `migration_update4_contact`) rewrites the old formats (9555405839, +91 95554 05839 and similar) and removes "Gharoli" from public settings. The WhatsApp field is skipped, because WhatsApp needs a country-code format.
- Links: `tel:` links use `tel:09555405839`, and WhatsApp links turn a leading 0 into 91.
- The Clinic settings form now validates phones as text, so the leading zero survives.
- The second number, 080765 36165, is unchanged.

**5. Billing lines.**
- (a) The name columns were too narrow (about 75 px at 1366 px), and single-line inputs hid long text. Name and description are now stacked auto-growing text areas in one wide column.
- (b) The `.tbl td` CSS rule out-ranked the wrapping utilities, so long text overlapped in the invoice view. It is now `.tbl :where(td)`.
- (c) Rows were keyed by their index, so deleting a row could shift values between rows. Rows now have stable keys.
- The datalist was replaced by an inline suggestion list that cannot cover the description field.
- Verified: names and descriptions save and reopen the same, and the PDF matches.

**6. Contact Us enquiries.** The existing table `contact_messages` and the `/api/public/contact` route were extended. The old "Messages" tab in Settings now redirects to the new page.
- Fields: Patient Name, Mobile (Indian mobile validation), Email (optional), Subject, Message (10 to 2000 characters).
- Each enquiry gets an ID `ENQ-YYYY-NNNN`, a date and time, and a status of New, In Progress or Resolved.
- Duplicate prevention: the same form submission, or the same mobile and message within 15 minutes, is not saved twice.
- Spam protection:
  - rate limiting of 5 per 10 minutes plus the existing form limiter;
  - a honeypot field;
  - a too-fast-submit check;
  - a link limit.
- Email alert:
  - goes to the admin email (drvandanamishra24@gmail.com) through the existing SMTP setup;
  - includes the patient details and a dashboard link;
  - uses Reply-To set to the patient's email;
  - can optionally go to staff too, from a setting.
- The enquiry is saved before the email is sent. If the email fails, the enquiry is kept and the dashboard shows that the alert failed.
- New dashboard page, "Contact Enquiries" (sidebar badge with the New count):
  - search, status tabs, date filters and a detail view;
  - status changes;
  - replies by email, a logged phone call or an internal note, with history;
  - delete for admins only, audited.
  - Staff can view, change status and reply.
- On the form: a success message with the enquiry ID clears the form, double submits are blocked, and on an error the typed data is kept.

## Security

- **Admin and staff API responses:** `Cache-Control: no-store`, so pages are not cached after logout.
- **Server headers:** `Permissions-Policy` on all responses, and `X-Robots-Tag: noindex` on `/api`.
- **Login timing:** when the account doesn't exist, login now compares against a real bcrypt hash. This stops anyone telling an unknown email from a wrong password by how long the reply takes. The error message is the same for both.
- **Uploads:** image files are checked by their content (JPEG/PNG/WebP magic bytes), not just by the declared type.
- **`client/vercel.json` headers:** HSTS, nosniff, X-Frame-Options SAMEORIGIN, Referrer-Policy, Permissions-Policy and COOP. `/admin` and `/staff` also get noindex and no-store.
- **Not changed:** the existing helmet, rate limits, httpOnly SameSite cookies, session revocation and SMTP encryption are kept. SMTP credentials were not read, printed or changed.

## Speed

- The public site was already code-split and prerendered: about 115 kB gzipped of JS on the first visit, with the admin code loaded only after login. Images are WebP with 640 px variants.
- No risky changes were made here. Long cache headers stay on assets and images.

## Database changes (live Neon, applied 19 Dec 2026)

`contact_messages`:
- New columns: enquiry_code (unique), updated_at, status_changed_by, client_ref (unique), source_ip_hash, notify_status, notify_error.
- The status check is now new / in_progress / resolved. Old statuses map as read → in_progress and replied → resolved; the live table had 0 rows.

Other changes:
- New table `contact_replies`.
- Settings: phone and address migrated once.

No patient, billing or user records were touched.

A backup of the live settings (SMTP rows excluded) and contact messages was taken before the change:
`C:\Users\user\AppData\Local\Temp\claude\s\531989435907\scratchpad\livebackup\pre-update4.json`

## Files

**Modified, server:**
- src/createApp.js
- src/db/schema.sql
- src/middleware/index.js
- src/routes/admin.js
- src/routes/auth.js
- src/routes/public.js
- src/services/pdf.js
- src/services/settings.js
- src/services/storage.js
- test/update2.test.mjs

**Created, server:**
- src/routes/enquiries.js
- test/update4.test.mjs

**Modified, client:**
- vercel.json
- scripts/prerender.mjs
- src/index.css
- src/components/admin/ui.jsx
- src/components/admin/AdminLayout.jsx
- src/context/SettingsContext.jsx
- src/lib/format.js
- src/seo/meta.js
- src/pages/admin/AdminApp.jsx
- src/pages/admin/Billing.jsx
- src/pages/admin/Settings.jsx
- src/pages/site/Pages.jsx

**Created, client:**
- src/pages/admin/Enquiries.jsx

## Tests

- **Server:** `npm test` gives 49 passed, 0 failed. This includes 12 new Update 4 tests:
  - phone and address, and the migration;
  - enquiry save and email (with a local fake SMTP server);
  - duplicates and spam;
  - email failure, permissions and the status mapping;
  - billing persistence;
  - the PDF signature block on long invoices;
  - headers, uploads and login timing.
- **Browser (throwaway database):**
  - admin and staff login fields; logout and refresh;
  - billing at 1366, 768 and 375 px; invoice view and PDF (signature block below the payments received seen);
  - Contact form at 375 px: validation, success with an ID, form cleared;
  - Enquiries page at 430 and 1920 px with a reply and status change;
  - no horizontal scroll on the home page at 1920 and 768 px.
- **Live:** after the change, the API health check is OK, the public settings show `09555405839` and the address has no Gharoli. No test enquiries were created on live.

## Remaining configuration

1. **Deploy** both the API (staysmile-api.vercel.app) and the website. The live database is already migrated. The old deployed API code may fail when marking a message read until it is redeployed.
2. In the API's environment, set **APP_URL** (or CLIENT_ORIGIN) to the live website address, for example https://staysmile.vercel.app. The dashboard link in the email uses it.
3. SMTP comes from the existing `SMTP_*` environment variables. After deploying, send one real test from the Contact page to confirm the email arrives.
4. Optional: in Backup & Settings → Clinic info, tick "Also email new Contact Us enquiries to every active staff account" if staff should get the alert too.
