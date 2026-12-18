import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireRole, validate, httpError } from '../middleware/index.js';
import { audit } from '../services/storage.js';
import { createFollowUp } from '../services/appointments.js';
import { sendAppointmentSms } from '../services/sms.js';
import { TREATMENT_SELECT } from '../services/queries.js';
import { str, optStr, optDate, money, time, pageQuery } from './schemas.js';
import { today } from '../services/time.js';

const r = Router();
const round = (n) => Math.round(n * 100) / 100;

/**
 * A medicine line. In a treatment it is a prescription (price optional, not billed).
 * In billing the invoice route requires unit_price, and the amount is always worked out on the server.
 */
export const medicationSchema = z.object({
  medicine_name: str(150).min(1, 'Enter the medicine name'),
  dosage: optStr(100),
  frequency: optStr(100),
  duration: optStr(100),
  medication_date: optDate,
  instructions: optStr(500),
  quantity: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().positive('Quantity must be more than 0').max(10000).default(1)),
  unit_price: z.preprocess((v) => (v === '' || v == null ? undefined : v), money.optional()),
});

const TREATMENT_STATUSES = ['planned', 'in_progress', 'completed'];

const schema = z.object({
  patient_id: z.coerce.number().int().positive({ message: 'Select a patient' }).optional(),
  // Staff can identify the patient by Patient ID instead of the internal id.
  patient_code: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), str(30).optional()),
  appointment_id: z.coerce.number().int().positive().optional().nullable(),
  treatment_name: str(150).min(2, 'Enter the treatment name'),
  tooth_number: optStr(50),
  description: optStr(2000),
  treatment_date: optDate,
  estimated_cost: money.optional(), // the treatment cost (charge) for this treatment
  status: z.enum(TREATMENT_STATUSES).default('completed'),
  next_visit_date: optDate,
  next_visit_time: z.preprocess((v) => (v === '' ? undefined : v), time.optional()),
  clinical_notes: optStr(4000),
  dentist_name: optStr(100),
  medications: z.array(medicationSchema).max(30).optional(),
  send_sms: z.boolean().optional(),
});

/** Finds the (active) patient by internal id or by Patient ID. */
export async function resolvePatient({ patient_id, patient_code }) {
  let p = null;
  if (patient_code) p = await db.one('SELECT * FROM patients WHERE upper(patient_code) = upper($1) AND deleted_at IS NULL', [patient_code.trim()]);
  else if (patient_id) p = await db.one('SELECT * FROM patients WHERE id = $1 AND deleted_at IS NULL', [patient_id]);
  if (!p) {
    const msg = patient_code ? `No patient found with Patient ID ${patient_code.trim().toUpperCase()}` : 'Select a patient';
    throw httpError(400, msg, { fields: { patient_id: msg } });
  }
  return p;
}

r.get('/', async (req, res) => {
  const { limit, offset, page } = pageQuery(req.query);
  const params = [];
  const where = ['p.deleted_at IS NULL'];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (req.query.patient_id) add('t.patient_id = ?', Number(req.query.patient_id));
  if (req.query.patient_code) add('upper(p.patient_code) = upper(?)', String(req.query.patient_code).trim());
  if (req.query.search) add('(lower(t.treatment_name) LIKE ? OR lower(p.full_name) LIKE ? OR lower(p.patient_code) LIKE ? OR p.mobile LIKE ?)', `%${String(req.query.search).toLowerCase()}%`);
  if (req.query.status) add('t.status = ?', req.query.status);
  if (req.query.from) add('t.treatment_date >= ?', req.query.from);
  if (req.query.to) add('t.treatment_date <= ?', req.query.to);
  const billed = req.query.billed === '1' ? 'WHERE x.invoice_id IS NOT NULL' : req.query.billed === '0' ? 'WHERE x.invoice_id IS NULL' : '';
  const inner = `${TREATMENT_SELECT} WHERE ${where.join(' AND ')}`;
  const total = (await db.one(`SELECT COUNT(*)::int AS n FROM (${inner}) x ${billed}`, params)).n;
  const rows = await db.many(`SELECT * FROM (${inner}) x ${billed} ORDER BY x.treatment_date DESC, x.id DESC LIMIT ${limit} OFFSET ${offset}`, params);
  res.json({ rows, total, page, limit });
});

/** Treatments of one patient that can still be billed (completed or in progress, not on an active invoice). */
r.get('/unbilled', async (req, res) => {
  const patient = await resolvePatient({ patient_id: Number(req.query.patient_id) || undefined, patient_code: req.query.patient_code || undefined });
  const rows = await db.many(
    `SELECT * FROM (${TREATMENT_SELECT} WHERE t.patient_id = $1 AND t.status IN ('completed','in_progress')) x
     WHERE x.invoice_id IS NULL ORDER BY x.treatment_date, x.id`,
    [patient.id],
  );
  res.json({ patient: { id: patient.id, patient_code: patient.patient_code, full_name: patient.full_name, mobile: patient.mobile, email: patient.email }, rows });
});

r.get('/:id', async (req, res) => {
  const t = await db.one(`${TREATMENT_SELECT} WHERE t.id = $1`, [Number(req.params.id)]);
  if (!t) throw httpError(404, 'Treatment not found');
  res.json(t);
});

r.post('/', validate(schema), async (req, res) => {
  const b = req.body;
  const patient = await resolvePatient(b);
  const result = await db.tx(async (q) => {
    let followUp = null;
    if (b.next_visit_date) {
      followUp = await createFollowUp(q, { patient, date: b.next_visit_date, time: b.next_visit_time, treatment: b.treatment_name, parentId: b.appointment_id || null, doctor: b.dentist_name, userId: req.user.id });
    }
    const { rows } = await q.query(
      `INSERT INTO patient_treatments (patient_id, appointment_id, treatment_name, tooth_number, description, treatment_date, estimated_cost, status, next_visit_date, follow_up_appointment_id, clinical_notes, dentist_name, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [patient.id, b.appointment_id || null, b.treatment_name, b.tooth_number, b.description, b.treatment_date || today(), round(b.estimated_cost || 0), b.status, b.next_visit_date, followUp?.id || null, b.clinical_notes, b.dentist_name, req.user.id],
    );
    const t = rows[0];
    for (const m of b.medications || []) {
      // Prescriptions written with a treatment are not billed here; they are priced on the invoice.
      await q.query(
        'INSERT INTO medications (patient_id, treatment_id, medicine_name, dosage, frequency, duration, medication_date, instructions, quantity) VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::date, $8::date),$9,$10)',
        [patient.id, t.id, m.medicine_name, m.dosage, m.frequency, m.duration, m.medication_date, t.treatment_date, m.instructions, m.quantity ?? 1],
      );
    }
    if (b.appointment_id && b.status === 'completed') {
      await q.query(`UPDATE appointments SET status = 'visited', status_changed_at = now() WHERE id = $1 AND patient_id = $2 AND status IN ('pending','scheduled','confirmed','follow_up','overdue')`, [b.appointment_id, patient.id]);
    }
    await audit(q, req.user.id, 'create', 'treatment', t.id, { patient_id: patient.id, patient_code: patient.patient_code, cost: t.estimated_cost });
    return { treatment: t, followUp };
  });
  if (result.followUp && b.send_sms !== false) await sendAppointmentSms('confirmed', result.followUp);
  res.status(201).json(result);
});

r.put('/:id', validate(schema.omit({ medications: true, next_visit_time: true, send_sms: true, patient_id: true, patient_code: true })), async (req, res) => {
  const b = req.body;
  const id = Number(req.params.id);
  const current = await db.one(`${TREATMENT_SELECT} WHERE t.id = $1`, [id]);
  if (!current) throw httpError(404, 'Treatment not found');
  const cost = round(b.estimated_cost ?? current.estimated_cost);
  // Once a treatment is on an invoice its charge is fixed there. Change the price through the invoice (discount) instead.
  if (current.invoice_id && Math.abs(cost - current.estimated_cost) > 0.001) {
    throw httpError(400, `This treatment is already billed on ${current.invoice_number}, so its cost cannot be changed here. Adjust the invoice instead.`, { fields: { estimated_cost: `Billed on ${current.invoice_number}` } });
  }
  const t = await db.one(
    `UPDATE patient_treatments SET treatment_name = $1, tooth_number = $2, description = $3, treatment_date = COALESCE($4::date, treatment_date), estimated_cost = $5,
       status = $6, clinical_notes = $7, dentist_name = $8, next_visit_date = $9 WHERE id = $10 RETURNING *`,
    [b.treatment_name, b.tooth_number, b.description, b.treatment_date, cost, b.status, b.clinical_notes, b.dentist_name, b.next_visit_date, id],
  );
  const changes = {};
  for (const k of ['treatment_name', 'tooth_number', 'treatment_date', 'estimated_cost', 'status', 'dentist_name']) {
    if (String(current[k] ?? '') !== String(t[k] ?? '')) changes[k] = { from: current[k], to: t[k] };
  }
  await audit(null, req.user.id, 'update', 'treatment', t.id, { patient_id: t.patient_id, changes });
  res.json(await db.one(`${TREATMENT_SELECT} WHERE t.id = $1`, [id]));
});

r.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const current = await db.one(`${TREATMENT_SELECT} WHERE t.id = $1`, [id]);
  if (!current) throw httpError(404, 'Treatment not found');
  if (current.invoice_id) throw httpError(400, `This treatment is billed on ${current.invoice_number}. Cancel or edit that invoice first.`);
  const t = await db.one('DELETE FROM patient_treatments WHERE id = $1 RETURNING id, patient_id, treatment_name, estimated_cost', [id]);
  await audit(null, req.user.id, 'delete', 'treatment', t.id, t);
  res.json({ ok: true });
});

// Stand-alone prescriptions for a patient
r.post('/medications', validate(z.object({ patient_id: z.coerce.number().int().positive(), medications: z.array(medicationSchema).min(1) })), async (req, res) => {
  const rows = [];
  for (const m of req.body.medications) {
    rows.push(
      await db.one(
        'INSERT INTO medications (patient_id, medicine_name, dosage, frequency, duration, medication_date, instructions, quantity) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
        [req.body.patient_id, m.medicine_name, m.dosage, m.frequency, m.duration, m.medication_date || today(), m.instructions, m.quantity ?? 1],
      ),
    );
  }
  res.status(201).json(rows);
});

export { TREATMENT_STATUSES };
export default r;
