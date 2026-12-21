import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireRole, validate, httpError } from '../middleware/index.js';
import { nextId } from '../services/ids.js';
import { audit } from '../services/storage.js';
import { INVOICE_AGG, refreshInvoiceStatus } from '../services/queries.js';
import { invoicePdf, outstandingStatementPdf, pdfBuffer, rs } from '../services/pdf.js';
import { sendEmail, escapeHtml } from '../services/email.js';
import { getSetting } from '../services/settings.js';
import { today, formatDate } from '../services/time.js';
import { str, optStr, optDate, money, PAYMENT_METHODS, pageQuery } from './schemas.js';
import { medicationSchema, resolvePatient } from './treatments.js';
import { recordPayment } from './payments.js';
import { canonicalBillNames } from '../services/catalog.js';

const r = Router();
const round = (n) => Math.round(n * 100) / 100;

/**
 * A treatment line: Treatment | Description | Quantity | Rate/Unit | Total.
 * With treatment_id it bills a treatment from the patient's history (name, tooth, date and cost come from that record).
 * tooth_number, treatment_date and the per-line discount are kept for older invoices; new bills use the invoice-level discount.
 */
const itemSchema = z.object({
  treatment_id: z.coerce.number().int().positive().optional().nullable(),
  treatment_name: str(150).min(1, 'Enter the treatment name'),
  tooth_number: optStr(50),
  description: optStr(500),
  treatment_date: optDate,
  quantity: z.coerce.number().positive('Quantity must be more than 0').max(1000).default(1),
  rate: money.default(0),
  discount: money.default(0),
});

/** Other / additional expenses: laboratory work, crowns, X-rays and similar pass-through costs. */
const expenseSchema = z.object({
  expense_name: str(150).min(1, 'Enter the expense name'),
  description: optStr(500),
  expense_date: optDate,
  quantity: z.coerce.number().positive('Quantity must be more than 0').max(1000).default(1),
  unit_price: money,
});

/** A billed medicine: the unit price is required. */
const billedMedicineSchema = medicationSchema.extend({
  unit_price: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number({ message: 'Enter the unit price' }).min(0, 'Must be 0 or more').max(10_000_000)),
});

const invoiceSchema = z.object({
  patient_id: z.coerce.number().int().positive({ message: 'Select a patient' }).optional(),
  patient_code: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), str(30).optional()),
  invoice_date: optDate,
  dentist_name: optStr(100),
  treatment_date: optDate,
  // The Payment Due Date was removed from invoices in Update 5 (Dec 2026). A due_date sent by an older client is ignored;
  // values already stored on older invoices are kept in the database but no longer shown.
  additional_charges: money.default(0),
  notes: optStr(2000),
  items: z.array(itemSchema).max(100).default([]),
  expenses: z.array(expenseSchema).max(50).default([]),
  medications: z.array(billedMedicineSchema).max(50).default([]),
  // Invoice-level discount on the grand subtotal: a fixed amount or a percentage. Checked and worked out on the server.
  discount_type: z.preprocess((v) => (v === '' || v == null ? null : v), z.enum(['fixed', 'percent']).nullable().optional()),
  discount_value: z.preprocess((v) => (v === '' || v == null ? 0 : v), z.coerce.number({ message: 'Enter a valid discount' }).min(0, 'Discount cannot be negative').max(10_000_000)).default(0),
  apply_advance: z.boolean().optional(),
  // A random token the form generates once; a repeated submit returns the invoice already created.
  client_ref: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(64).optional()),
  payment: z
    .object({ amount: z.coerce.number().positive('Enter an amount above 0'), method: z.enum(PAYMENT_METHODS), reference: optStr(120), notes: optStr(500) })
    .optional()
    .nullable(),
});

/**
 * Resolves treatment lines against the patient's treatment history and recalculates every total on the server.
 * Runs inside the transaction: linked treatments are row-locked so two invoices cannot bill the same treatment.
 */
async function compute(q, b, patientId, invoiceId = null) {
  if (!b.items.length && !b.expenses.length && !b.medications.length) {
    throw httpError(400, 'Add at least one treatment, expense or medicine to the bill.', { fields: { items: 'Add at least one line' } });
  }
  const ids = b.items.map((i) => i.treatment_id).filter(Boolean);
  if (new Set(ids).size !== ids.length) throw httpError(400, 'The same treatment is selected twice on this bill.');
  const linked = {};
  if (ids.length) {
    const { rows } = await q.query('SELECT * FROM patient_treatments WHERE id = ANY($1::int[]) FOR UPDATE', [ids]);
    for (const t of rows) linked[t.id] = t;
    const { rows: billed } = await q.query(
      `SELECT ii.treatment_id, i.invoice_number FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
       WHERE ii.treatment_id = ANY($1::int[]) AND i.status <> 'cancelled' AND ($2::int IS NULL OR i.id <> $2)`,
      [ids, invoiceId],
    );
    if (billed.length) {
      const t = linked[billed[0].treatment_id];
      throw httpError(409, `"${t?.treatment_name || 'This treatment'}" is already billed on ${billed[0].invoice_number}. A treatment can only be billed once.`);
    }
  }
  const items = b.items.map((it) => {
    let line = it;
    if (it.treatment_id) {
      const t = linked[it.treatment_id];
      if (!t || t.patient_id !== patientId) throw httpError(400, 'A selected treatment does not belong to this patient.');
      if (t.status === 'planned') throw httpError(400, `"${t.treatment_name}" is only planned. Mark it in progress or completed before billing.`);
      line = { ...it, treatment_name: t.treatment_name, tooth_number: t.tooth_number, treatment_date: t.treatment_date, description: it.description ?? t.description, quantity: 1, rate: Number(t.estimated_cost) };
    }
    const gross = round(line.quantity * line.rate);
    if (line.discount > gross) throw httpError(400, `Discount on "${line.treatment_name}" cannot exceed its amount.`);
    return { ...line, amount: round(gross - line.discount), gross };
  });
  const expenses = b.expenses.map((e) => ({ ...e, amount: round(e.quantity * e.unit_price) }));
  const medications = b.medications.map((m) => ({ ...m, quantity: m.quantity ?? 1, amount: round((m.quantity ?? 1) * m.unit_price) }));
  const subtotal = round(items.reduce((s, i) => s + i.gross, 0));
  const lineDiscounts = round(items.reduce((s, i) => s + i.discount, 0));
  const expense_total = round(expenses.reduce((s, e) => s + e.amount, 0));
  const medicine_total = round(medications.reduce((s, m) => s + m.amount, 0));
  const totals = applyDiscount({ subtotal, expense_total, medicine_total, additional_charges: b.additional_charges, lineDiscounts }, b.discount_type, b.discount_value);
  return { items, expenses, medications, subtotal, expense_total, medicine_total, ...totals };
}

/**
 * Grand subtotal = treatment + other expenses + other medicines (+ additional charges and minus per-line discounts, both only
 * on older invoices). The discount is a fixed amount or a percentage of the grand subtotal, never more than it.
 * Final payable = grand subtotal - discount. discount_total stores every discount on the invoice.
 */
export function applyDiscount({ subtotal, expense_total, medicine_total, additional_charges = 0, lineDiscounts = 0 }, type, value) {
  const grand = round(subtotal + expense_total + medicine_total + Number(additional_charges || 0) - lineDiscounts);
  const v = Number(value || 0);
  if (!Number.isFinite(v) || v < 0) throw httpError(400, 'The discount cannot be negative.', { fields: { discount_value: 'Cannot be negative' } });
  let discount = 0;
  if (type === 'percent') {
    if (v > 100) throw httpError(400, 'A percentage discount must be between 0 and 100.', { fields: { discount_value: 'Between 0 and 100' } });
    discount = round((grand * v) / 100);
  } else if (type === 'fixed') {
    if (v > grand + 0.001) throw httpError(400, `The discount (${rs(v)}) cannot be more than the subtotal (${rs(grand)}).`, { fields: { discount_value: 'More than the subtotal' } });
    discount = round(v);
  }
  const hasDiscount = (type === 'fixed' || type === 'percent') && discount > 0;
  return {
    grand_subtotal: grand,
    discount_amount: discount,
    discount_type: hasDiscount ? type : null,
    discount_value: hasDiscount ? round(v) : 0,
    discount_total: round(lineDiscounts + discount),
    total: round(grand - discount),
  };
}

export async function loadInvoice(id) {
  const inv = await db.one(`${INVOICE_AGG} WHERE i.id = $1`, [id]);
  if (!inv) throw httpError(404, 'Invoice not found');
  const [items, expenses, medications, payments, emails, patient] = await Promise.all([
    db.many(
      `SELECT ii.*, t.status AS treatment_status FROM invoice_items ii LEFT JOIN patient_treatments t ON t.id = ii.treatment_id WHERE ii.invoice_id = $1 ORDER BY ii.id`,
      [id],
    ),
    db.many('SELECT * FROM invoice_expenses WHERE invoice_id = $1 ORDER BY id', [id]),
    db.many('SELECT * FROM medications WHERE invoice_id = $1 ORDER BY id', [id]),
    db.many('SELECT y.*, u.name AS received_by_name FROM payments y LEFT JOIN users u ON u.id = y.received_by WHERE invoice_id = $1 ORDER BY paid_at', [id]),
    db.many('SELECT e.*, u.name AS sent_by_name FROM invoice_emails e LEFT JOIN users u ON u.id = e.sent_by WHERE e.invoice_id = $1 ORDER BY e.id DESC', [id]),
    db.one('SELECT email FROM patients WHERE id = $1', [inv.patient_id]),
  ]);
  const lineDiscounts = round(items.reduce((s, i) => s + Number(i.discount || 0), 0));
  const grand_subtotal = round(inv.subtotal + inv.expense_total + inv.medicine_total + inv.additional_charges - lineDiscounts);
  return {
    ...inv,
    patient_email: patient?.email || null,
    balance: round(inv.total - inv.amount_paid),
    line_discounts: lineDiscounts,
    grand_subtotal,
    discount_amount: round(inv.discount_total - lineDiscounts),
    items,
    expenses,
    medications,
    payments,
    emails,
  };
}

async function writeChildren(q, invoiceId, patientId, c, invoiceDate) {
  for (const it of c.items) {
    await q.query(
      'INSERT INTO invoice_items (invoice_id, treatment_id, treatment_name, tooth_number, description, treatment_date, quantity, rate, discount, amount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [invoiceId, it.treatment_id || null, it.treatment_name, it.tooth_number, it.description, it.treatment_date, it.quantity, it.rate, it.discount, it.amount],
    );
  }
  for (const e of c.expenses) {
    await q.query(
      'INSERT INTO invoice_expenses (invoice_id, expense_name, description, expense_date, quantity, unit_price, amount) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [invoiceId, e.expense_name, e.description, e.expense_date || invoiceDate, e.quantity, e.unit_price, e.amount],
    );
  }
  for (const m of c.medications) {
    await q.query(
      'INSERT INTO medications (patient_id, invoice_id, medicine_name, dosage, frequency, duration, medication_date, instructions, quantity, unit_price, amount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [patientId, invoiceId, m.medicine_name, m.dosage, m.frequency, m.duration, m.medication_date || invoiceDate, m.instructions, m.quantity, m.unit_price, m.amount],
    );
  }
}

const summaryOf = (c) => ({ treatment: c.subtotal, expenses: c.expense_total, medicines: c.medicine_total, subtotal: c.grand_subtotal, discount: c.discount_total, discount_type: c.discount_type, discount_value: c.discount_value, total: c.total });

r.get('/', async (req, res) => {
  const { limit, offset, page } = pageQuery(req.query);
  const params = [];
  const where = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (req.query.patient_id) add('i.patient_id = ?', Number(req.query.patient_id));
  if (req.query.status) add('i.status = ?', req.query.status);
  if (req.query.from) add('i.invoice_date >= ?', req.query.from);
  if (req.query.to) add('i.invoice_date <= ?', req.query.to);
  if (req.query.search) add('(lower(i.invoice_number) LIKE ? OR lower(p.full_name) LIKE ? OR lower(p.patient_code) LIKE ? OR p.mobile LIKE ?)', `%${String(req.query.search).toLowerCase()}%`);
  const inner = `${INVOICE_AGG} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const outer = req.query.outstanding === '1' ? `WHERE x.status <> 'cancelled' AND x.total - x.amount_paid > 0.009` : '';
  const total = await db.one(`SELECT COUNT(*)::int AS n, COALESCE(SUM(x.total - x.amount_paid),0) AS bal FROM (${inner}) x ${outer}`, params);
  const rows = await db.many(`SELECT x.*, x.total - x.amount_paid AS balance FROM (${inner}) x ${outer} ORDER BY ${req.query.outstanding === '1' ? 'x.invoice_date ASC, x.id ASC' : 'x.invoice_date DESC, x.id DESC'} LIMIT ${limit} OFFSET ${offset}`, params);
  res.json({ rows, total: total.n, totalBalance: total.bal, page, limit });
});

// Printable statement of every unpaid invoice (optionally for one patient).
// Admin only since Update 5: staff accounts have no export options, and the API refuses them too.
r.get('/outstanding/statement.pdf', requireRole('admin'), async (req, res) => {
  const pid = req.query.patient_id ? Number(req.query.patient_id) : null;
  const rows = await db.many(
    `SELECT * FROM (${INVOICE_AGG} WHERE i.status <> 'cancelled' AND ($1::int IS NULL OR i.patient_id = $1)) x WHERE x.total - x.amount_paid > 0.009 ORDER BY x.invoice_date, x.id`,
    [pid],
  );
  const patient = pid ? await db.one('SELECT * FROM patients WHERE id = $1', [pid]) : null;
  await outstandingStatementPdf(res, rows, { patient }, req.query.download === '1');
});

r.get('/:id', async (req, res) => res.json(await loadInvoice(Number(req.params.id))));

r.get('/:id/pdf', async (req, res) => {
  await invoicePdf(res, await loadInvoice(Number(req.params.id)), req.query.download === '1');
});

r.post('/', validate(invoiceSchema), async (req, res) => {
  const b = req.body;
  if (b.client_ref) {
    const existing = await db.one('SELECT id FROM invoices WHERE client_ref = $1', [b.client_ref]);
    if (existing) return res.status(200).json({ ...(await loadInvoice(existing.id)), duplicate: true });
  }
  const patient = await resolvePatient(b);
  const invoiceDate = b.invoice_date || today();

  const id = await db.tx(async (q) => {
    // Treatment and expense names must come from the billing catalog (the dropdowns); stored in the catalog's spelling.
    Object.assign(b, await canonicalBillNames(q, b));
    const c = await compute(q, b, patient.id);
    const number = await nextId(q, 'invoice');
    const { rows } = await q.query(
      `INSERT INTO invoices (invoice_number, patient_id, invoice_date, dentist_name, treatment_date, subtotal, discount_total, additional_charges, expense_total, medicine_total, total, notes, created_by, client_ref, discount_type, discount_value)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [number, patient.id, invoiceDate, b.dentist_name, b.treatment_date, c.subtotal, c.discount_total, b.additional_charges, c.expense_total, c.medicine_total, c.total, b.notes, req.user.id, b.client_ref || null, c.discount_type, c.discount_value],
    );
    const invoiceId = rows[0].id;
    await writeChildren(q, invoiceId, patient.id, c, invoiceDate);

    let paid = 0;
    if (b.apply_advance) {
      // Allocate unapplied advance payments (oldest first) that fit within the bill.
      const { rows: adv } = await q.query(`SELECT id, amount FROM payments WHERE patient_id = $1 AND invoice_id IS NULL AND status = 'success' ORDER BY paid_at FOR UPDATE`, [patient.id]);
      for (const a of adv) {
        if (paid + a.amount <= c.total + 0.001) {
          await q.query('UPDATE payments SET invoice_id = $1 WHERE id = $2', [invoiceId, a.id]);
          await audit(q, req.user.id, 'apply_advance', 'payment', a.id, { invoice_id: invoiceId, amount: a.amount });
          paid += a.amount;
        }
      }
    }
    if (b.payment?.amount) {
      if (paid + b.payment.amount > c.total + 0.001) throw httpError(400, 'The payment is more than the bill total. Record the extra as an advance payment instead.', { fields: { 'payment.amount': 'More than the remaining balance' } });
      await recordPayment(q, { patient_id: patient.id, invoice_id: invoiceId, ...b.payment }, req.user.id);
    }
    await refreshInvoiceStatus(q, invoiceId);
    await audit(q, req.user.id, 'create', 'invoice', invoiceId, { invoice_number: number, patient_code: patient.patient_code, ...summaryOf(c), treatment_ids: c.items.map((i) => i.treatment_id).filter(Boolean) });
    return invoiceId;
  });
  res.status(201).json(await loadInvoice(id));
});

r.put('/:id', validate(invoiceSchema.omit({ payment: true, apply_advance: true, client_ref: true })), async (req, res) => {
  const id = Number(req.params.id);
  const current = await loadInvoice(id);
  if (current.status === 'cancelled') throw httpError(400, 'A cancelled invoice cannot be edited.');
  const b = req.body;
  const patient = await resolvePatient(b);
  if (patient.id !== current.patient_id && current.payments.length) throw httpError(400, 'The patient cannot be changed after payments have been recorded.');
  const invoiceDate = b.invoice_date || current.invoice_date;
  await db.tx(async (q) => {
    // Release this invoice's own treatment links first, so they can be re-linked by the edited lines.
    await q.query('DELETE FROM invoice_items WHERE invoice_id = $1', [id]);
    // Names already on this invoice stay allowed, so an older bill can be edited after a catalog item changes.
    Object.assign(b, await canonicalBillNames(q, b, { items: current.items.filter((i) => !i.treatment_id).map((i) => i.treatment_name), expenses: current.expenses.map((e) => e.expense_name) }));
    const c = await compute(q, b, patient.id, id);
    if (c.total + 0.001 < current.amount_paid) throw httpError(400, `The new total (${rs(c.total)}) is less than the ${rs(current.amount_paid)} already paid. Reverse a payment first.`);
    await q.query(
      `UPDATE invoices SET patient_id = $1, invoice_date = $2, dentist_name = $3, treatment_date = $4, subtotal = $5, discount_total = $6,
         additional_charges = $7, expense_total = $8, medicine_total = $9, total = $10, notes = $11, discount_type = $13, discount_value = $14 WHERE id = $12`,
      [patient.id, invoiceDate, b.dentist_name, b.treatment_date, c.subtotal, c.discount_total, b.additional_charges, c.expense_total, c.medicine_total, c.total, b.notes, id, c.discount_type, c.discount_value],
    );
    await q.query('DELETE FROM invoice_expenses WHERE invoice_id = $1', [id]);
    await q.query('DELETE FROM medications WHERE invoice_id = $1', [id]);
    await writeChildren(q, id, patient.id, c, invoiceDate);
    await refreshInvoiceStatus(q, id);
    await audit(q, req.user.id, 'update', 'invoice', id, {
      invoice_number: current.invoice_number,
      before: { treatment: current.subtotal, discount: current.discount_total, discount_type: current.discount_type, discount_value: current.discount_value, expenses: current.expense_total, medicines: current.medicine_total, additional: current.additional_charges, total: current.total },
      after: { ...summaryOf(c), additional: b.additional_charges },
    });
  });
  res.json(await loadInvoice(id));
});

/** Applies, changes or removes the discount on an existing bill (admin and staff). The total is recalculated on the server. */
r.patch(
  '/:id/discount',
  validate(invoiceSchema.pick({ discount_type: true, discount_value: true })),
  async (req, res) => {
    const id = Number(req.params.id);
    const current = await loadInvoice(id);
    if (current.status === 'cancelled') throw httpError(400, 'A cancelled invoice cannot be changed.');
    const t = applyDiscount(
      { subtotal: current.subtotal, expense_total: current.expense_total, medicine_total: current.medicine_total, additional_charges: current.additional_charges, lineDiscounts: current.line_discounts },
      req.body.discount_type,
      req.body.discount_value,
    );
    if (t.total + 0.001 < current.amount_paid) throw httpError(400, `With this discount the total (${rs(t.total)}) would be less than the ${rs(current.amount_paid)} already paid. Reverse a payment first.`, { fields: { discount_value: 'Too large for the amount already paid' } });
    await db.tx(async (q) => {
      await q.query('UPDATE invoices SET discount_type = $2, discount_value = $3, discount_total = $4, total = $5 WHERE id = $1', [id, t.discount_type, t.discount_value, t.discount_total, t.total]);
      await refreshInvoiceStatus(q, id);
      await audit(q, req.user.id, 'discount', 'invoice', id, {
        invoice_number: current.invoice_number,
        before: { discount_type: current.discount_type, discount_value: current.discount_value, discount: current.discount_amount, total: current.total },
        after: { discount_type: t.discount_type, discount_value: t.discount_value, discount: t.discount_amount, total: t.total },
      });
    });
    res.json(await loadInvoice(id));
  },
);

r.post('/:id/cancel', requireRole('admin'), validate(z.object({ reason: str(300).min(3, 'Give a reason') })), async (req, res) => {
  const inv = await loadInvoice(Number(req.params.id));
  if (inv.status === 'cancelled') throw httpError(400, 'This invoice is already cancelled.');
  if (inv.payments.some((p) => p.status === 'success')) throw httpError(400, 'Reverse or refund the payments on this invoice before cancelling it.');
  const released = inv.items.map((i) => i.treatment_id).filter(Boolean);
  await db.tx(async (q) => {
    await q.query(`UPDATE invoices SET status = 'cancelled', notes = concat_ws(E'\\n', notes, $2::text) WHERE id = $1`, [inv.id, `Cancelled: ${req.body.reason}`]);
    // The billed treatments become billable again on a new invoice.
    await q.query('UPDATE invoice_items SET treatment_id = NULL WHERE invoice_id = $1', [inv.id]);
    await audit(q, req.user.id, 'cancel', 'invoice', inv.id, { reason: req.body.reason, total: inv.total, released_treatment_ids: released });
  });
  res.json(await loadInvoice(inv.id));
});

/**
 * Emails the invoice PDF to the patient's registered email address.
 * Every attempt is recorded; the invoice is only marked as emailed when the SMTP server accepts the message.
 */
r.post('/:id/email', async (req, res) => {
  const inv = await loadInvoice(Number(req.params.id));
  if (inv.status === 'cancelled') throw httpError(400, 'A cancelled invoice cannot be emailed.');
  if (!inv.patient_email) throw httpError(400, `${inv.patient_name} has no registered email address. Add one to the patient record first.`, { data: { noEmail: true } });
  const clinic = await getSetting('clinic');
  const phones = [clinic.phoneDisplay, clinic.phone2Display].filter(Boolean).join(' / ');
  const pdf = await pdfBuffer(invoicePdf, inv);
  const balance = Math.max(0, inv.balance);
  const subject = `Invoice ${inv.invoice_number} from ${clinic.name}`;
  const text = [
    `Dear ${inv.patient_name},`,
    '',
    `Please find attached invoice ${inv.invoice_number} dated ${formatDate(inv.invoice_date)} from ${clinic.name}.`,
    `Total: ${rs(inv.total)}   Amount received: ${rs(inv.amount_paid)}   Balance: ${rs(balance)}`,
    '',
    `For any questions, please call ${phones}.`,
    '',
    `${clinic.name}`,
    clinic.address,
  ].join('\n');
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1d2b3a;font-size:14px;line-height:1.5">
    <p>Dear ${escapeHtml(inv.patient_name)},</p>
    <p>Please find attached invoice <b>${escapeHtml(inv.invoice_number)}</b> dated ${escapeHtml(formatDate(inv.invoice_date))} from ${escapeHtml(clinic.name)}.</p>
    <table style="border-collapse:collapse;margin:12px 0">
      <tr><td style="padding:4px 16px 4px 0;color:#66788a">Total</td><td style="padding:4px 0;font-weight:600">${escapeHtml(rs(inv.total))}</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#66788a">Amount received</td><td style="padding:4px 0">${escapeHtml(rs(inv.amount_paid))}</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#66788a">Balance</td><td style="padding:4px 0;font-weight:600;color:#1677c9">${escapeHtml(rs(balance))}</td></tr>
    </table>
    <p>For any questions, please call ${escapeHtml(phones)}.</p>
    <p style="color:#66788a">${escapeHtml(clinic.name)}<br>${escapeHtml(clinic.address)}</p>
  </div>`;
  let result;
  try {
    result = await sendEmail({ to: inv.patient_email, replyTo: clinic.adminEmail || undefined, subject, text, html, attachments: [{ filename: `${inv.invoice_number}.pdf`, content: pdf, contentType: 'application/pdf' }] });
  } catch (err) {
    await db.query('INSERT INTO invoice_emails (invoice_id, to_email, status, error, sent_by) VALUES ($1,$2,$3,$4,$5)', [inv.id, inv.patient_email, 'failed', err.message.slice(0, 500), req.user.id]);
    await audit(null, req.user.id, 'email_failed', 'invoice', inv.id, { to: inv.patient_email, error: err.message.slice(0, 200) });
    throw httpError(err.status || 502, `The invoice was not sent: ${err.message}`, { expose: true, data: { invoice: await loadInvoice(inv.id) } });
  }
  await db.tx(async (q) => {
    await q.query('INSERT INTO invoice_emails (invoice_id, to_email, status, message_id, sent_by) VALUES ($1,$2,$3,$4,$5)', [inv.id, inv.patient_email, 'sent', result.messageId || null, req.user.id]);
    await q.query('UPDATE invoices SET emailed_at = now() WHERE id = $1', [inv.id]);
    await audit(q, req.user.id, inv.emailed_at ? 'email_resent' : 'emailed', 'invoice', inv.id, { to: inv.patient_email });
  });
  res.json({ ok: true, to: inv.patient_email, invoice: await loadInvoice(inv.id) });
});

export default r;
