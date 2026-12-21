import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireRole, validate, httpError } from '../middleware/index.js';
import { nextId } from '../services/ids.js';
import { notify } from '../services/notifications.js';
import { audit } from '../services/storage.js';
import { listPatients, PATIENT_AGG, INVOICE_AGG, TREATMENT_SELECT } from '../services/queries.js';
import { patientRecordPdf } from '../services/pdf.js';
import { today, ageFromDob } from '../services/time.js';
import { str, optStr, optDate, mobile, optMobile, optEmail, pageQuery } from './schemas.js';

const r = Router();

const patientSchema = z.object({
  full_name: str(120).min(2, 'Enter the patient’s full name'),
  mobile,
  alt_mobile: optMobile,
  email: optEmail,
  gender: z.preprocess((v) => (v === '' ? null : v), z.enum(['male', 'female', 'other']).nullable().optional()),
  // Age is compulsory; date of birth is no longer collected (older records keep theirs).
  age: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : typeof v === 'string' ? v.trim() : v),
    z.coerce
      .number({ message: 'Enter the patient’s age' })
      .int('Age must be a whole number of years')
      .min(0, 'Age cannot be negative')
      .max(120, 'Enter a realistic age (0–120)'),
  ),
  address: optStr(500),
  registration_date: optDate,
  medical_history: optStr(),
  allergies: optStr(),
  conditions: optStr(),
  emergency_contact_name: optStr(120),
  emergency_contact_phone: optMobile,
  notes: optStr(),
  status: z.enum(['active', 'inactive']).optional(),
  // Set after staff confirm that a matching mobile number is a legitimate shared family number.
  confirm_shared_mobile: z.boolean().optional(),
  from_appointment_id: z.coerce.number().int().optional(),
});

const FIELDS = ['full_name', 'mobile', 'alt_mobile', 'email', 'gender', 'age', 'address', 'medical_history', 'allergies', 'conditions', 'emergency_contact_name', 'emergency_contact_phone', 'notes'];

const withAge = (p) => (p ? { ...p, age: p.age ?? ageFromDob(p.dob) } : p);

async function findMobileMatches(mobileNo, excludeId = null) {
  return db.many(
    `SELECT id, patient_code, full_name, mobile, alt_mobile FROM patients
     WHERE deleted_at IS NULL AND (mobile = $1 OR alt_mobile = $1) AND ($2::int IS NULL OR id <> $2) ORDER BY id`,
    [mobileNo, excludeId],
  );
}

function assertNoDuplicate(body, matches) {
  if (!matches.length) return false;
  const sameName = matches.find((m) => m.full_name.trim().toLowerCase() === body.full_name.trim().toLowerCase());
  if (sameName) {
    throw httpError(409, `${sameName.full_name} is already registered with this mobile number as ${sameName.patient_code}.`, { data: { duplicate: true, matches } });
  }
  if (!body.confirm_shared_mobile) {
    throw httpError(409, 'This mobile number is already used by another patient. If it is a shared family number, confirm to continue.', {
      data: { sharedMobile: true, matches },
    });
  }
  return true;
}

r.get('/', async (req, res) => {
  const { limit, offset, page } = pageQuery(req.query);
  const result = await listPatients(
    { search: req.query.search?.trim(), status: req.query.status, from: req.query.from, to: req.query.to, balance: req.query.balance },
    { limit, offset, sort: req.query.sort },
  );
  res.json({ ...result, rows: result.rows.map(withAge), page, limit });
});

r.get('/check-duplicate', async (req, res) => {
  const m = (await import('../services/phone.js')).normalizeMobile(req.query.mobile);
  res.json({ matches: m ? await findMobileMatches(m, req.query.exclude ? Number(req.query.exclude) : null) : [] });
});

// Exact Patient ID lookup (SSDC-2026-0001 or an older SDC-2026-0001), used by treatment and billing forms.
r.get('/by-code/:code', async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const p = await db.one('SELECT id, patient_code, full_name, mobile, email, age, dob, gender, status FROM patients WHERE upper(patient_code) = $1 AND deleted_at IS NULL', [code]);
  if (!p) throw httpError(404, `No patient found with Patient ID ${code}`);
  res.json(withAge(p));
});

r.post('/', validate(patientSchema), async (req, res) => {
  const b = req.body;
  const shared = assertNoDuplicate(b, await findMobileMatches(b.mobile));
  const patient = await db.tx(async (q) => {
    const code = await nextId(q, 'patient');
    const cols = [...FIELDS, 'patient_code', 'registration_date', 'status', 'shared_mobile', 'created_by'];
    const vals = [...FIELDS.map((f) => b[f] ?? null), code, b.registration_date || today(), b.status || 'active', shared, req.user.id];
    const { rows } = await q.query(`INSERT INTO patients (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, vals);
    const p = rows[0];
    if (b.from_appointment_id) {
      await q.query('UPDATE appointments SET patient_id = $1, updated_at = now() WHERE id = $2 AND patient_id IS NULL', [p.id, b.from_appointment_id]);
    }
    await notify(q, { type: 'new_patient', title: 'New patient registered', message: `${p.full_name} (${p.patient_code}) · ${p.mobile}`, patientId: p.id, dedupeKey: `patient:${p.id}` });
    await audit(q, req.user.id, 'create', 'patient', p.id, { patient_code: code, shared_mobile: shared });
    return p;
  });
  res.status(201).json(withAge(patient));
});

r.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const p = await db.one(`SELECT x.*, x.total_billed - x.total_paid AS outstanding FROM (${PATIENT_AGG} WHERE p.id = $2) x`, [today(), id]);
  if (!p) throw httpError(404, 'Patient not found');
  const [appointments, treatments, medications, invoices, payments] = await Promise.all([
    db.many('SELECT * FROM appointments WHERE patient_id = $1 ORDER BY appointment_date DESC, appointment_time DESC', [id]),
    db.many(`${TREATMENT_SELECT} WHERE t.patient_id = $1 ORDER BY t.treatment_date DESC, t.id DESC`, [id]),
    db.many('SELECT m.*, i.invoice_number FROM medications m LEFT JOIN invoices i ON i.id = m.invoice_id WHERE m.patient_id = $1 ORDER BY medication_date DESC, id DESC', [id]),
    db.many(`${INVOICE_AGG} WHERE i.patient_id = $1 ORDER BY i.invoice_date DESC, i.id DESC`, [id]),
    db.many('SELECT y.*, i.invoice_number, u.name AS received_by_name FROM payments y LEFT JOIN invoices i ON i.id = y.invoice_id LEFT JOIN users u ON u.id = y.received_by WHERE y.patient_id = $1 ORDER BY paid_at DESC', [id]),
  ]);
  // Next visit: the earliest upcoming active appointment, or a recommended next-visit date from a treatment.
  const ACTIVE = ['pending', 'scheduled', 'confirmed', 'follow_up'];
  const nextVisit = [
    ...appointments.filter((a) => ACTIVE.includes(a.status)).map((a) => a.appointment_date),
    ...treatments.map((t) => t.next_visit_date),
  ].filter((d) => d && d >= today()).sort()[0];

  // One chronological history across every module.
  const timeline = [
    { date: p.registration_date, type: 'registration', title: 'Registered as a patient', detail: p.patient_code },
    ...appointments.map((a) => ({ date: a.appointment_date, time: a.appointment_time, type: 'appointment', title: `Appointment · ${a.status.replace('_', ' ')}`, detail: a.treatment || '', ref: a.id })),
    ...treatments.map((t) => ({ date: t.treatment_date, type: 'treatment', title: `Treatment · ${t.treatment_name}`, detail: [t.tooth_number && `Tooth ${t.tooth_number}`, t.description].filter(Boolean).join(' · '), ref: t.id })),
    ...medications.map((m) => ({ date: m.medication_date, type: 'medication', title: `Prescribed · ${m.medicine_name}`, detail: [m.dosage, m.frequency, m.duration].filter(Boolean).join(' · ') })),
    ...invoices.map((i) => ({ date: i.invoice_date, type: 'invoice', title: `Invoice ${i.invoice_number}`, detail: `₹${i.total.toFixed(2)} · ${i.status}`, ref: i.id })),
    ...payments.map((y) => ({ date: today(new Date(y.paid_at)), type: 'payment', title: `Payment ${y.receipt_number}`, detail: `₹${y.amount.toFixed(2)} · ${y.method.replace('_', ' ')}${y.status !== 'success' ? ` · ${y.status}` : ''}`, ref: y.id })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  res.json({ patient: withAge(p), appointments, treatments, medications, invoices, payments, timeline, nextVisit: nextVisit || null });
});

r.put('/:id', validate(patientSchema), async (req, res) => {
  const id = Number(req.params.id);
  const current = await db.one('SELECT * FROM patients WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!current) throw httpError(404, 'Patient not found');
  const b = req.body;
  let shared = current.shared_mobile;
  if (b.mobile !== current.mobile) shared = assertNoDuplicate(b, await findMobileMatches(b.mobile, id));
  const sets = FIELDS.map((f, i) => `${f} = $${i + 1}`);
  const vals = FIELDS.map((f) => b[f] ?? null);
  vals.push(b.registration_date || current.registration_date, b.status || current.status, shared, id);
  const p = await db.one(
    `UPDATE patients SET ${sets.join(', ')}, registration_date = $${vals.length - 3}, status = $${vals.length - 2}, shared_mobile = $${vals.length - 1}, updated_at = now()
     WHERE id = $${vals.length} RETURNING *`,
    vals,
  );
  // Keep the name and number on future appointments in step with the patient record.
  await db.query(
    `UPDATE appointments SET patient_name = $1, mobile = $2 WHERE patient_id = $3 AND appointment_date >= $4 AND status IN ('pending','scheduled','confirmed','follow_up')`,
    [p.full_name, p.mobile, id, today()],
  );
  await audit(null, req.user.id, 'update', 'patient', id);
  res.json(withAge(p));
});

// Soft delete: the record and its Patient ID are retained so the ID can never be issued again.
r.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const p = await db.one('UPDATE patients SET deleted_at = now(), status = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING patient_code', [id, 'inactive']);
  if (!p) throw httpError(404, 'Patient not found');
  await audit(null, req.user.id, 'delete', 'patient', id, { patient_code: p.patient_code });
  res.json({ ok: true });
});

// Full patient record export (PDF): admin only since Update 5. Staff see the record on screen only.
r.get('/:id/record.pdf', requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const p = await db.one(`SELECT x.*, x.total_billed - x.total_paid AS outstanding FROM (${PATIENT_AGG} WHERE p.id = $2) x`, [today(), id]);
  if (!p) throw httpError(404, 'Patient not found');
  const [appointments, treatments, medications, invoices, payments] = await Promise.all([
    db.many('SELECT * FROM appointments WHERE patient_id = $1 ORDER BY appointment_date DESC', [id]),
    db.many('SELECT * FROM patient_treatments WHERE patient_id = $1 ORDER BY treatment_date DESC', [id]),
    db.many('SELECT * FROM medications WHERE patient_id = $1 ORDER BY medication_date DESC', [id]),
    db.many(`${INVOICE_AGG} WHERE i.patient_id = $1 ORDER BY i.invoice_date DESC`, [id]),
    db.many('SELECT y.*, i.invoice_number FROM payments y LEFT JOIN invoices i ON i.id = y.invoice_id WHERE y.patient_id = $1 ORDER BY paid_at DESC', [id]),
  ]);
  await patientRecordPdf(res, { patient: withAge(p), appointments, treatments, medications, invoices, payments }, req.query.download === '1');
});

export default r;
