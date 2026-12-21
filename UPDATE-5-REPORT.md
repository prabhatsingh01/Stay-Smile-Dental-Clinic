# Update 5 report (21 Dec 2026)

Mobile dashboard, invoice subtotal, no Payment Due Date, billing dropdowns, 10-minute appointments, no staff exports.
Not committed or deployed yet.

## What changed

### 0. Dashboard on phones (admin and staff)
- Tables on phones/tablets are compact cards: two fields per line on phones (three on tablets), with the label above the value. Action buttons get their own line. (`client/src/index.css`)
- Calendar: the dentist filter is full width on phones; month view shows a count per day (tap it for the day view) instead of names that did not fit; week view no longer leaves a big empty block per day. (`Appointments.jsx`)
- Pop-up windows use less padding on phones, the footer buttons fill the width and stay clear of the iPhone home bar. (`components/admin/ui.jsx`)
- Discount fields on the bill stack when there is no room, so "No discount" is no longer cut off. (`Billing.jsx`)
- Checked every dashboard page as admin and staff at 320 px and 375 px wide: no page scrolls sideways (only the swipeable tab strips do, as intended).

### 1. Subtotals block after the Medicine section
- The subtotals no longer sit under each table. One block appears right after the Medicine section (bill form, invoice page and PDF), with one line per section: Treatment subtotal, Medicine subtotal, Other expenses subtotal, then the Grand Total of all the subtotals.
- The summary below shows Discount, Final Payable Amount, Amount Received and Outstanding Balance (no separate "Grand total (all subtotals)" row). Invoice labels use Capitalised Words in the bill form, invoice page and PDF.
- camelCase names: `treatmentSubtotal`, `medicineSubtotal`, `otherExpensesSubtotal`, `subtotal`, `discountAmount`, `grandTotal` in `billTotals()` (client) and `invoiceTotals()` (server PDF).
- Totals, discount and payments are calculated exactly as before; no line details were removed.

### 2. Payment Due Date removed
- Removed from: bill form, invoice page, invoice PDF (printed, downloaded, emailed), invoice list, Outstanding page, patient billing tab, outstanding statement PDF, outstanding Excel report.
- The API ignores a `due_date` sent by an older client. The `invoices.due_date` column stays (old values are kept, nothing deleted); payment status and balances do not use it.
- Note: the "payment overdue" reminder only fires for older invoices that still have a due date.

### 3. Treatment and Other Expenses dropdowns
- New table `billing_catalog` (kind treatment/expense, name, description, rate, active). There was no list of treatments or expenses in the database before (the names were hard-coded in the website code), so one table holds both lists.
- On first start it fills itself once from the clinic's own records: every treatment name already used in treatment history or on invoices, and every expense already billed, each with its latest rate. It also adds the old fixed names, without a rate.
- API `/api/billing-catalog`: admin and staff can read the list; only the admin can add, edit or hide items. Names are unique per list, ignoring capitals.
- Bill form: searchable dropdowns for Treatment and Other Expenses (type to filter, keyboard works). Choosing an item fills in its description and rate; quantity stays editable; the total is quantity × rate. Loading, empty and error (with "Try again") states. Add and remove rows work as before. Treatments ticked from the patient's history work as before.
- The server only accepts names from the list and saves them as the list spells them. Names already on an older invoice stay allowed when that invoice is edited.
- Admin screen: Settings → Billing items (add, edit, hide or show).
- Tip: the first fill can produce near-duplicates from older free-typed names (for example "Dental Crown" and "Dental Crowns"). Hide the ones you don't want in Settings → Billing items.

### 4. 10-minute appointment times
- Slots are 09:00, 09:10, 09:20 … within clinic hours, everywhere: admin, staff, follow-ups and the website booking form. A session starting at an odd time (e.g. 10:05) starts its slots at 10:10.
- The API refuses any time not on the 10-minute grid (booking, rescheduling, follow-ups, website). Clinic hours, the booking window and the double-booking check work as before.
- The old "slot length" setting is replaced by a fixed note in Settings → Working hours.

### 5. No exports for staff
- Hidden for staff: patient Excel export menu, patient record download/print, appointment/treatment Export buttons (list pages and patient profile), outstanding statement and Excel export, Reports "Download Excel" and statement PDF. Staff's menu item now says "Reports" (on-screen previews only).
- Server: every `?format=xlsx` report, `/invoices/outstanding/statement.pdf` and `/patients/:id/record.pdf` return 403 for staff. Admin exports work as before.
- Kept for staff: printing or downloading a single invoice or payment receipt, because the front desk hands these to patients. Ask if you want these removed for staff too.

## Database changes
- Added: table `billing_catalog` and unique index `uq_billing_catalog_name` (in `server/src/db/schema.sql`), plus a one-time fill guarded by the settings row `migration_update5_catalog`.
- Nothing changed or dropped in existing tables.
- **Not applied to the live Neon database yet.** It is additive and applies itself the first time the updated API starts (local or on Vercel).

## Tests
- `npm test` in `server/`: 58 of 58 pass (49 existing tests plus 9 new ones in `server/test/update5.test.mjs`). Three existing billing tests now add their made-up treatment names to the catalog first, because bills only accept names from the list.
- New tests cover: the catalog list and its permissions; catalog-only names on bills; the one-time fill from existing records; the consolidated subtotal and totals (also checked in the PDF text, including position after the Medicine section); no due date in the PDF, statement or report; 10-minute slots and their enforcement (admin, staff, website, reschedule, follow-up); conflict checking; staff 403 on every export and admin 200.
- Browser check on a throwaway local database, phone width, as staff: the dropdown searches and fills in the description and the ₹1,500 rate; qty 2 + expense ₹250 + medicine 6 × ₹5 showed a subtotal of ₹3,280; the invoice saved and showed the same single subtotal and no due date; no export buttons on any staff page.
- `vite build` succeeds.
