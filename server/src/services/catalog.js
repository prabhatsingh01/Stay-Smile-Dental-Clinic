import { db } from '../db/index.js';
import { httpError } from '../middleware/index.js';

export const CATALOG_KINDS = ['treatment', 'expense'];

// The names the billing form offered before Update 5 (they were hard-coded in the website code). They are moved into
// the database once, so the dropdowns are filled from the database only. No rates are invented for them.
const STARTER_TREATMENTS = [
  'Root Canal Treatment (RCT)', 'Tooth Extraction', 'Surgical Tooth Extraction', 'GIC Dental Fillings', 'Laser Dental Fillings',
  'Teeth Scaling and Cleaning', 'Removable Partial Dentures (RPD)', 'Complete Dentures', 'Dental Crowns', 'Dental Bridges',
  'Orthodontics and Braces', 'Dental Implants', 'Check-up', 'General Consultation / Check-up',
];
const STARTER_EXPENSES = ['Dental Lab Charges', 'Crown Fabrication Charges', 'X-ray Charges', 'External Laboratory Charges', 'Other Miscellaneous Expenses'];

const MARKER = 'migration_update5_catalog';

/**
 * Runs once (marker row in settings), so items the admin later renames or deactivates are never re-added.
 * Fills the catalog from the clinic's own records: every treatment name already used in treatment history or on
 * invoices, and every other-expense name already billed, with the most recent rate used for it. The former fixed
 * name lists are added too, without a rate.
 */
export async function seedCatalog() {
  if (await db.one('SELECT 1 AS x FROM settings WHERE key = $1', [MARKER])) return;
  await db.tx(async (q) => {
    // Treatments: latest rate from invoice lines, else the latest estimated cost in treatment history.
    await q.query(`
      INSERT INTO billing_catalog (kind, name, rate)
      SELECT DISTINCT ON (lower(name)) 'treatment', name, rate FROM (
        SELECT btrim(ii.treatment_name) AS name, ii.rate AS rate, i.created_at AS at, 1 AS pri
          FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE i.status <> 'cancelled'
        UNION ALL
        SELECT btrim(treatment_name), estimated_cost, created_at, 2 FROM patient_treatments
      ) x WHERE name <> '' AND lower(name) <> 'other'
      ORDER BY lower(name), pri, at DESC
      ON CONFLICT (kind, lower(name)) DO NOTHING`);
    await q.query(`
      INSERT INTO billing_catalog (kind, name, rate)
      SELECT DISTINCT ON (lower(btrim(e.expense_name))) 'expense', btrim(e.expense_name), e.unit_price
        FROM invoice_expenses e JOIN invoices i ON i.id = e.invoice_id
       WHERE btrim(e.expense_name) <> ''
       ORDER BY lower(btrim(e.expense_name)), i.created_at DESC
      ON CONFLICT (kind, lower(name)) DO NOTHING`);
    for (const [kind, names] of [['treatment', STARTER_TREATMENTS], ['expense', STARTER_EXPENSES]]) {
      for (const name of names) await q.query('INSERT INTO billing_catalog (kind, name) VALUES ($1, $2) ON CONFLICT (kind, lower(name)) DO NOTHING', [kind, name]);
    }
    await q.query(`INSERT INTO settings (key, value) VALUES ($1, to_jsonb(now()::text)) ON CONFLICT (key) DO NOTHING`, [MARKER]);
  });
}

export async function listCatalog({ kind, search, includeInactive = false } = {}) {
  const params = [];
  const where = [];
  if (kind) {
    params.push(kind);
    where.push(`kind = $${params.length}`);
  }
  if (!includeInactive) where.push('active');
  if (search) {
    params.push(`%${String(search).toLowerCase()}%`);
    where.push(`(lower(name) LIKE $${params.length} OR lower(COALESCE(description,'')) LIKE $${params.length})`);
  }
  return db.many(`SELECT * FROM billing_catalog ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY kind, lower(name)`, params);
}

/**
 * Checks the names on a bill against the catalog and returns them in the catalog's spelling.
 * New treatment lines (not linked to treatment history) and other-expense lines must name an active catalog item.
 * Names already on the invoice being edited stay allowed, so older bills can still be edited after an item is
 * renamed or deactivated.
 */
export async function canonicalBillNames(q, { items, expenses }, existing = { items: [], expenses: [] }) {
  const { rows } = await q.query('SELECT kind, name FROM billing_catalog WHERE active');
  const map = { treatment: new Map(), expense: new Map() };
  for (const r of rows) map[r.kind].set(r.name.trim().toLowerCase(), r.name);
  const keep = {
    treatment: new Set(existing.items.map((n) => String(n).trim().toLowerCase())),
    expense: new Set(existing.expenses.map((n) => String(n).trim().toLowerCase())),
  };
  const fix = (kind, name, field, i) => {
    const key = String(name || '').trim().toLowerCase();
    if (map[kind].has(key)) return map[kind].get(key);
    if (keep[kind].has(key)) return String(name).trim();
    const what = kind === 'treatment' ? 'treatment' : 'expense';
    throw httpError(400, `"${name}" is not in the list of ${what}s. Choose one from the list (the admin can add it in Settings > Billing items).`, {
      fields: { [`${field}.${i}.${kind === 'treatment' ? 'treatment_name' : 'expense_name'}`]: `Choose a ${what} from the list` },
    });
  };
  return {
    items: items.map((it, i) => (it.treatment_id ? it : { ...it, treatment_name: fix('treatment', it.treatment_name, 'items', i) })),
    expenses: expenses.map((e, i) => ({ ...e, expense_name: fix('expense', e.expense_name, 'expenses', i) })),
  };
}
