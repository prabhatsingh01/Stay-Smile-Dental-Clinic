import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireRole, validate, httpError } from '../middleware/index.js';
import { nextId } from '../services/ids.js';
import { audit } from '../services/storage.js';
import { refreshInvoiceStatus } from '../services/queries.js';
import { receiptPdf } from '../services/pdf.js';
import { today, addDays } from '../services/time.js';
import { str, optStr, PAYMENT_METHODS, pageQuery } from './schemas.js';

const r = Router();

/** Inserts a successful payment inside a transaction and refreshes the invoice it belongs to. */
export async function recordPayment(q, { patient_id, invoice_id = null, amount, method, reference = null, notes = null, paid_at = null, client_ref = null }, userId) {
  const transactionId = await nextId(q, 'transaction');
  const receipt = await nextId(q, 'receipt');
  const { rows } = await q.query(
    `INSERT INTO payments (transaction_id, receipt_number, patient_id, invoice_id, amount, method, reference, notes, is_advance, received_by, paid_at, client_ref)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, COALESCE($11::timestamptz, now()), $12) RETURNING *`,
    [transactionId, receipt, patient_id, invoice_id, amount, method, reference, notes, !invoice_id, userId, paid_at, client_ref || null],
  );
  await refreshInvoiceStatus(q, invoice_id);
  await audit(q, userId, 'create', 'payment', rows[0].id, { amount, method, invoice_id });
  return rows[0];
}

const PAY_SELECT = `SELECT y.*, p.patient_code, p.full_name AS patient_name, p.mobile, i.invoice_number, i.total AS invoice_total,
    u.name AS received_by_name, rv.name AS reversed_by_name,
    to_char(y.paid_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS pay_date,
    to_char(y.paid_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') AS pay_time
  FROM payments y JOIN patients p ON p.id = y.patient_id LEFT JOIN invoices i ON i.id = y.invoice_id
  LEFT JOIN users u ON u.id = y.received_by LEFT JOIN users rv ON rv.id = y.reversed_by`;

/** Shared filter builder for the table, the summary and the Excel export. */
export function paymentFilters(qs) {
  const params = [];
  const where = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (qs.from) add(`(y.paid_at AT TIME ZONE 'Asia/Kolkata')::date >= ?::date`, qs.from);
  if (qs.to) add(`(y.paid_at AT TIME ZONE 'Asia/Kolkata')::date <= ?::date`, qs.to);
  if (qs.method) {
    const methods = String(qs.method).split(',').filter((m) => PAYMENT_METHODS.includes(m));
    if (methods.length) add('y.method = ANY(?::text[])', methods);
  }
  if (qs.status) add('y.status = ?', qs.status);
  if (qs.patient_id) add('y.patient_id = ?', Number(qs.patient_id));
  if (qs.invoice_id) add('y.invoice_id = ?', Number(qs.invoice_id));
  if (qs.ids) add('y.id = ANY(?::int[])', String(qs.ids).split(',').map(Number).filter(Boolean));
  if (qs.search) {
    add(
      '(lower(y.transaction_id) LIKE ? OR lower(y.receipt_number) LIKE ? OR lower(p.full_name) LIKE ? OR lower(p.patient_code) LIKE ? OR p.mobile LIKE ? OR lower(COALESCE(i.invoice_number,\'\')) LIKE ?)',
      `%${String(qs.search).toLowerCase()}%`,
    );
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function listPayments(qs, { limit = 50, offset = 0 } = {}) {
  const { where, params } = paymentFilters(qs);
  const total = (await db.one(`SELECT COUNT(*)::int AS n FROM payments y JOIN patients p ON p.id = y.patient_id LEFT JOIN invoices i ON i.id = y.invoice_id ${where}`, params)).n;
  const rows = await db.many(`${PAY_SELECT} ${where} ORDER BY y.paid_at DESC, y.id DESC LIMIT ${limit} OFFSET ${offset}`, params);
  return { rows, total };
}

/**
 * Staff see one patient's (or one invoice's) payment history, and otherwise only today's transactions.
 * Clinic-wide history, totals and analytics stay with admins: enforced here, not just hidden in the UI.
 */
export function scopeForRole(user, qs) {
  if (user.role === 'admin') return { ...qs };
  const scoped = { ...qs };
  delete scoped.ids;
  if (!qs.patient_id && !qs.invoice_id) {
    scoped.from = today();
    scoped.to = today();
  }
  return scoped;
}

r.get('/', async (req, res) => {
  const { limit, offset, page } = pageQuery(req.query);
  const scoped = scopeForRole(req.user, req.query);
  res.json({ ...(await listPayments(scoped, { limit, offset })), page, limit, scope: req.user.role === 'admin' ? 'all' : scoped.patient_id || scoped.invoice_id ? 'patient' : 'today' });
});

/** Operational figures every signed-in user may see: today's takings and patient balances, nothing clinic-wide. */
r.get('/today', async (_req, res) => {
  const t = today();
  const ist = `(paid_at AT TIME ZONE 'Asia/Kolkata')::date`;
  const todays = await db.one(
    `SELECT COALESCE(SUM(amount),0) AS collection, COUNT(*)::int AS count FROM payments WHERE status = 'success' AND ${ist} = $1::date`,
    [t],
  );
  const outstanding = await db.one(
    `SELECT COALESCE(SUM(bal),0) AS amount, COUNT(DISTINCT patient_id)::int AS patients FROM (
       SELECT i.patient_id, i.total - COALESCE((SELECT SUM(amount) FROM payments y WHERE y.invoice_id = i.id AND y.status='success'),0) AS bal
       FROM invoices i WHERE i.status <> 'cancelled') x WHERE bal > 0.009`,
  );
  const recent = (await listPayments({ from: addDays(t, -6), to: t }, { limit: 10 })).rows;
  res.json({ date: t, today_collection: todays.collection, payments_today: todays.count, outstanding_balance: outstanding.amount, patients_with_balance: outstanding.patients, recent });
});

/**
 * Financial summary. Every figure comes from successful payment transactions only,
 * never from invoice totals or treatment estimates (except "outstanding", which is bills minus payments).
 */
r.get('/summary', requireRole('admin'), async (req, res) => {
  const t = today();
  const monthStart = `${t.slice(0, 8)}01`;
  const ist = `(paid_at AT TIME ZONE 'Asia/Kolkata')::date`;
  const totals = await db.one(
    `SELECT
       COALESCE(SUM(amount),0) AS total_received,
       COALESCE(SUM(amount) FILTER (WHERE ${ist} = $1::date),0) AS today,
       COALESCE(SUM(amount) FILTER (WHERE ${ist} >= $2::date),0) AS this_month,
       COALESCE(SUM(amount) FILTER (WHERE method = 'cash'),0) AS cash,
       COALESCE(SUM(amount) FILTER (WHERE method = 'upi'),0) AS upi,
       COALESCE(SUM(amount) FILTER (WHERE method IN ('debit_card','credit_card')),0) AS card,
       COALESCE(SUM(amount) FILTER (WHERE method = 'online'),0) AS online,
       COALESCE(SUM(amount) FILTER (WHERE method = 'bank_transfer'),0) AS bank_transfer,
       COALESCE(SUM(amount) FILTER (WHERE invoice_id IS NULL),0) AS advance,
       COUNT(*)::int AS transactions
     FROM payments WHERE status = 'success'`,
    [t, monthStart],
  );
  const outstanding = await db.one(
    `SELECT COALESCE(SUM(GREATEST(i.total - COALESCE(pd.s,0), 0)),0) AS amount, COUNT(*) FILTER (WHERE i.total - COALESCE(pd.s,0) > 0.009)::int AS invoices
     FROM invoices i LEFT JOIN (SELECT invoice_id, SUM(amount) s FROM payments WHERE status = 'success' GROUP BY invoice_id) pd ON pd.invoice_id = i.id
     WHERE i.status <> 'cancelled'`,
  );
  // Method breakdown for the selected range (defaults to all time).
  const { where, params } = paymentFilters({ from: req.query.from, to: req.query.to, status: 'success' });
  const methods = await db.many(
    `SELECT y.method, COALESCE(SUM(y.amount),0) AS amount, COUNT(*)::int AS count
     FROM payments y JOIN patients p ON p.id = y.patient_id LEFT JOIN invoices i ON i.id = y.invoice_id ${where} GROUP BY y.method`,
    params,
  );
  const rangeTotal = methods.reduce((s, m) => s + m.amount, 0);
  const byMethod = PAYMENT_METHODS.map((m) => {
    const row = methods.find((x) => x.method === m) || { amount: 0, count: 0 };
    return { method: m, amount: row.amount, count: row.count, percent: rangeTotal ? Math.round((row.amount / rangeTotal) * 1000) / 10 : 0 };
  });

  const from = req.query.from || addDays(t, -29);
  const to = req.query.to || t;
  const daily = await db.many(
    `SELECT d::date::text AS date, COALESCE(SUM(y.amount),0) AS amount, COALESCE(SUM(y.amount) FILTER (WHERE y.method='cash'),0) AS cash,
       COALESCE(SUM(y.amount) FILTER (WHERE y.method='upi'),0) AS upi, COALESCE(SUM(y.amount) FILTER (WHERE y.method IN ('debit_card','credit_card')),0) AS card,
       COALESCE(SUM(y.amount) FILTER (WHERE y.method NOT IN ('cash','upi','debit_card','credit_card')),0) AS other
     FROM generate_series($1::date, $2::date, interval '1 day') d
     LEFT JOIN payments y ON y.status = 'success' AND (y.paid_at AT TIME ZONE 'Asia/Kolkata')::date = d::date
     GROUP BY d ORDER BY d`,
    [from, to > addDays(from, 366) ? addDays(from, 366) : to],
  );
  const weekly = await db.many(
    `SELECT to_char(date_trunc('week', (paid_at AT TIME ZONE 'Asia/Kolkata')), 'YYYY-MM-DD') AS week, method, SUM(amount) AS amount, COUNT(*)::int AS count
     FROM payments WHERE status = 'success' AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date >= $1::date GROUP BY 1, 2 ORDER BY 1`,
    [addDays(t, -7 * 12)],
  );
  const monthly = await db.many(
    `SELECT to_char(date_trunc('month', (paid_at AT TIME ZONE 'Asia/Kolkata')), 'YYYY-MM') AS month, method, SUM(amount) AS amount, COUNT(*)::int AS count
     FROM payments WHERE status = 'success' AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date >= $1::date GROUP BY 1, 2 ORDER BY 1`,
    [addDays(monthStart, -365)],
  );
  // Billed amounts by category for the range: lab/other expenses are pass-through costs, kept apart from treatment charges.
  const billed = await db.one(
    `SELECT COALESCE(SUM(subtotal - discount_total),0) AS treatment, COALESCE(SUM(expense_total),0) AS expenses,
            COALESCE(SUM(medicine_total),0) AS medicines, COALESCE(SUM(additional_charges),0) AS additional, COALESCE(SUM(total),0) AS total
     FROM invoices WHERE status <> 'cancelled' AND ($1::date IS NULL OR invoice_date >= $1::date) AND ($2::date IS NULL OR invoice_date <= $2::date)`,
    [req.query.from || null, req.query.to || null],
  );
  const year = await db.one(
    `SELECT COALESCE(SUM(amount),0) AS amount FROM payments WHERE status = 'success' AND ${ist} >= $1::date`,
    [`${t.slice(0, 4)}-01-01`],
  );
  const refunds = await db.one(`SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'refunded'),0) AS refunded, COALESCE(SUM(amount) FILTER (WHERE status = 'reversed'),0) AS reversed, COUNT(*) FILTER (WHERE status <> 'success')::int AS count FROM payments`);
  res.json({ totals: { ...totals, this_year: year.amount, refunded: refunds.refunded, reversed: refunds.reversed, refund_count: refunds.count, outstanding: outstanding.amount, outstanding_invoices: outstanding.invoices }, billed, byMethod, rangeTotal, daily, weekly, monthly });
});

const paymentSchema = z.object({
  patient_id: z.coerce.number().int().positive({ message: 'Select a patient' }),
  invoice_id: z.coerce.number().int().positive().optional().nullable(),
  amount: z.coerce.number().positive('Enter an amount above 0').max(10_000_000),
  method: z.enum(PAYMENT_METHODS, { message: 'Choose a payment method' }),
  reference: optStr(120),
  notes: optStr(500),
  client_ref: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(64).optional()),
});

r.post('/', validate(paymentSchema), async (req, res) => {
  const b = req.body;
  if (b.client_ref) {
    // A repeated submit (double click, retry after a timeout) returns the payment already recorded.
    const existing = await db.one('SELECT id FROM payments WHERE client_ref = $1', [b.client_ref]);
    if (existing) return res.status(200).json({ ...(await db.one(`${PAY_SELECT} WHERE y.id = $1`, [existing.id])), duplicate: true });
  }
  const patient = await db.one('SELECT id FROM patients WHERE id = $1 AND deleted_at IS NULL', [b.patient_id]);
  if (!patient) throw httpError(400, 'Patient not found', { fields: { patient_id: 'Patient not found' } });
  const payment = await db.tx(async (q) => {
    if (b.invoice_id) {
      // Lock the invoice row so two simultaneous payments cannot overpay it.
      const { rows } = await q.query('SELECT * FROM invoices WHERE id = $1 FOR UPDATE', [b.invoice_id]);
      const inv = rows[0];
      if (!inv || inv.patient_id !== b.patient_id) throw httpError(400, 'That invoice does not belong to this patient.');
      if (inv.status === 'cancelled') throw httpError(400, 'This invoice is cancelled.');
      const paid = (await q.query(`SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE invoice_id = $1 AND status = 'success'`, [inv.id])).rows[0].s;
      const balance = Math.round((inv.total - paid) * 100) / 100;
      if (b.amount > balance + 0.001) {
        throw httpError(400, `The remaining balance on ${inv.invoice_number} is ₹${balance.toFixed(2)}. Record any extra as an advance payment.`, { fields: { amount: `Max ₹${balance.toFixed(2)}` } });
      }
    }
    return recordPayment(q, b, req.user.id);
  });
  res.status(201).json(await db.one(`${PAY_SELECT} WHERE y.id = $1`, [payment.id]));
});

// Refund / reversal: admin only, never deletes the transaction, and always leaves an audit trail.
r.post('/:id/reverse', requireRole('admin'), validate(z.object({ type: z.enum(['refunded', 'reversed']), reason: str(300).min(3, 'Give a reason') })), async (req, res) => {
  const id = Number(req.params.id);
  const p = await db.one('SELECT * FROM payments WHERE id = $1', [id]);
  if (!p) throw httpError(404, 'Payment not found');
  if (p.status !== 'success') throw httpError(400, `This payment is already ${p.status}.`);
  await db.tx(async (q) => {
    await q.query('UPDATE payments SET status = $1, reversed_by = $2, reversed_at = now(), reversal_reason = $3 WHERE id = $4', [req.body.type, req.user.id, req.body.reason, id]);
    await refreshInvoiceStatus(q, p.invoice_id);
    await audit(q, req.user.id, req.body.type === 'refunded' ? 'refund' : 'reverse', 'payment', id, { amount: p.amount, reason: req.body.reason, transaction_id: p.transaction_id });
  });
  res.json(await db.one(`${PAY_SELECT} WHERE y.id = $1`, [id]));
});

r.get('/:id', async (req, res) => {
  const p = await db.one(`${PAY_SELECT} WHERE y.id = $1`, [Number(req.params.id)]);
  if (!p) throw httpError(404, 'Payment not found');
  const trail = await db.many(`SELECT a.*, u.name AS user_name FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE entity = 'payment' AND entity_id = $1 ORDER BY a.created_at`, [String(p.id)]);
  res.json({ ...p, audit: trail });
});

r.get('/:id/receipt.pdf', async (req, res) => {
  const p = await db.one(`${PAY_SELECT} WHERE y.id = $1`, [Number(req.params.id)]);
  if (!p) throw httpError(404, 'Payment not found');
  if (p.invoice_id) {
    p.invoice_paid = (await db.one(`SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE invoice_id = $1 AND status = 'success'`, [p.invoice_id])).s;
  }
  await receiptPdf(res, p, req.query.download === '1');
});

export default r;
