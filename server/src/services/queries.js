import { db } from '../db/index.js';
import { today } from './time.js';

/** Per-patient financial and visit aggregates, joined onto the patients table. */
export const PATIENT_AGG = `
  SELECT p.*,
    (SELECT MAX(appointment_date) FROM appointments a WHERE a.patient_id = p.id AND a.status = 'visited') AS last_visit,
    (SELECT MIN(appointment_date) FROM appointments a WHERE a.patient_id = p.id
       AND a.status IN ('pending','scheduled','confirmed','follow_up') AND a.appointment_date >= $1::date) AS next_appointment,
    COALESCE((SELECT SUM(total) FROM invoices i WHERE i.patient_id = p.id AND i.status <> 'cancelled'), 0) AS total_billed,
    COALESCE((SELECT SUM(amount) FROM payments y WHERE y.patient_id = p.id AND y.status = 'success'), 0) AS total_paid
  FROM patients p`;

/**
 * Lists patients with filters. Used by the table and by the Excel export, so both always agree.
 * filters: { search, status, from, to, balance: 'outstanding', followUp: true, ids: [] }
 */
export async function listPatients(filters = {}, { limit = 25, offset = 0, sort = 'newest' } = {}) {
  const params = [today()];
  const where = ['p.deleted_at IS NULL'];
  if (filters.ids?.length) {
    params.push(filters.ids.map(Number));
    where.push(`p.id = ANY($${params.length}::int[])`);
  }
  if (filters.search) {
    params.push(`%${filters.search.toLowerCase()}%`);
    const i = params.length;
    where.push(`(lower(p.full_name) LIKE $${i} OR lower(p.patient_code) LIKE $${i} OR p.mobile LIKE $${i} OR COALESCE(p.alt_mobile,'') LIKE $${i})`);
  }
  if (filters.status) {
    params.push(filters.status);
    where.push(`p.status = $${params.length}`);
  }
  if (filters.from) {
    params.push(filters.from);
    where.push(`p.registration_date >= $${params.length}`);
  }
  if (filters.to) {
    params.push(filters.to);
    where.push(`p.registration_date <= $${params.length}`);
  }
  const outer = [];
  if (filters.balance === 'outstanding') outer.push('x.total_billed - x.total_paid > 0.009');
  const orderBy =
    { newest: 'x.id DESC', oldest: 'x.id ASC', name: 'lower(x.full_name) ASC', balance: '(x.total_billed - x.total_paid) DESC' }[sort] || 'x.id DESC';

  const base = `SELECT x.*, x.total_billed - x.total_paid AS outstanding FROM (${PATIENT_AGG} WHERE ${where.join(' AND ')}) x
                ${outer.length ? `WHERE ${outer.join(' AND ')}` : ''}`;
  const countRow = await db.one(`SELECT COUNT(*)::int AS n FROM (${base}) c`, params);
  const rows = await db.many(`${base} ORDER BY ${orderBy} LIMIT ${Number(limit)} OFFSET ${Number(offset)}`, params);
  return { rows, total: countRow.n };
}

/** Invoices with their paid amount and balance. */
export const INVOICE_AGG = `
  SELECT i.*, p.patient_code, p.full_name AS patient_name, p.mobile,
    COALESCE((SELECT SUM(amount) FROM payments y WHERE y.invoice_id = i.id AND y.status = 'success'), 0) AS amount_paid
  FROM invoices i JOIN patients p ON p.id = i.patient_id`;

/** Recomputes and stores an invoice's status from its successful payments. */
export async function refreshInvoiceStatus(q, invoiceId) {
  if (!invoiceId) return;
  await q.query(
    `UPDATE invoices i SET status = CASE
        WHEN i.status = 'cancelled' THEN 'cancelled'
        WHEN paid.s >= i.total - 0.009 AND (i.total > 0 OR i.discount_total > 0) THEN 'paid' -- a 100% discount settles the bill
        WHEN paid.s > 0 THEN 'partial'
        ELSE 'unpaid' END
     FROM (SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE invoice_id = $1 AND status = 'success') paid
     WHERE i.id = $1`,
    [invoiceId],
  );
}

/**
 * Treatments with their patient and billing state. A treatment counts as billed while a line on a
 * non-cancelled invoice points at it (cancelling the invoice releases it for billing again).
 */
export const TREATMENT_SELECT = `
  SELECT t.*, p.full_name AS patient_name, p.patient_code, p.mobile, u.name AS created_by_name,
    bi.invoice_id, bi.invoice_number, bi.invoice_status, bi.billed_amount
  FROM patient_treatments t
  JOIN patients p ON p.id = t.patient_id
  LEFT JOIN users u ON u.id = t.created_by
  LEFT JOIN LATERAL (
    SELECT ii.invoice_id, i.invoice_number, i.status AS invoice_status, ii.amount AS billed_amount
    FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
    WHERE ii.treatment_id = t.id AND i.status <> 'cancelled' LIMIT 1
  ) bi ON TRUE`;
