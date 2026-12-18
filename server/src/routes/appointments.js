import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { validate, httpError } from '../middleware/index.js';
import { getSetting } from '../services/settings.js';
import { availability, validateSlot } from '../services/hours.js';
import { notify } from '../services/notifications.js';
import { sendAppointmentSms } from '../services/sms.js';
import { audit } from '../services/storage.js';
import { withTracking, createFollowUp } from '../services/appointments.js';
import { today, addDays, formatDate, formatTime12 } from '../services/time.js';
import { str, optStr, date, optDate, time, mobile, optEmail, pageQuery } from './schemas.js';

const r = Router();
const SELECT = `SELECT a.*, p.patient_code, u.name AS created_by_name FROM appointments a
                LEFT JOIN patients p ON p.id = a.patient_id LEFT JOIN users u ON u.id = a.created_by`;

async function getAppt(id) {
  const a = await db.one(`${SELECT} WHERE a.id = $1`, [id]);
  if (!a) throw httpError(404, 'Appointment not found');
  return a;
}

function buildFilters(qs) {
  const t = today();
  const params = [];
  const where = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replace('?', `$${params.length}`));
  };
  switch (qs.view) {
    case 'today':
      add('a.appointment_date = ?', t);
      where.push(`a.status NOT IN ('rescheduled')`);
      break;
    case 'upcoming':
      add('a.appointment_date > ?', t);
      where.push(`a.status IN ('pending','scheduled','confirmed','follow_up')`);
      break;
    case 'missed':
      where.push(`a.status IN ('overdue','not_visited')`);
      break;
    case 'followups':
      where.push('a.is_follow_up');
      break;
    // Appointments whose date has arrived but are not yet marked Visited / Not Visited / Cancelled.
    case 'pending':
      add('a.appointment_date <= ?', t);
      where.push(`a.status IN ('pending','scheduled','confirmed','follow_up','overdue')`);
      break;
    case 'online':
      where.push(`a.source = 'website'`);
      break;
    default:
  }
  if (qs.status) add('a.status = ?', qs.status);
  if (qs.from) add('a.appointment_date >= ?', qs.from);
  if (qs.to) add('a.appointment_date <= ?', qs.to);
  if (qs.doctor) add('a.doctor_name = ?', qs.doctor);
  if (qs.patient_id) add('a.patient_id = ?', Number(qs.patient_id));
  if (qs.search) {
    params.push(`%${String(qs.search).toLowerCase()}%`);
    const i = params.length;
    where.push(`(lower(a.patient_name) LIKE $${i} OR a.mobile LIKE $${i} OR lower(COALESCE(p.patient_code,'')) LIKE $${i} OR lower(COALESCE(a.treatment,'')) LIKE $${i})`);
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

r.get('/', async (req, res) => {
  const { limit, offset, page } = pageQuery(req.query);
  const { where, params } = buildFilters(req.query);
  const order = req.query.view === 'missed' || req.query.order === 'desc' ? 'DESC' : 'ASC';
  const base = `FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id LEFT JOIN users u ON u.id = a.created_by ${where}`;
  const total = (await db.one(`SELECT COUNT(*)::int AS n ${base}`, params)).n;
  const rows = await db.many(
    `SELECT a.*, p.patient_code, u.name AS created_by_name ${base}
     ORDER BY a.appointment_date ${order}, a.appointment_time ${order} LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  res.json({ rows: rows.map(withTracking), total, page, limit });
});

// Everything in a date range, for the day / week / month calendar.
r.get('/calendar', validate(z.object({ from: date, to: date, doctor: str(100).optional() }), 'query'), async (req, res) => {
  const { from, to, doctor } = req.validQuery;
  if (to < from || to > addDays(from, 62)) throw httpError(400, 'Choose a range of up to 62 days.');
  const rows = await db.many(
    `${SELECT} WHERE a.appointment_date BETWEEN $1 AND $2 AND a.status <> 'rescheduled' AND ($3::text IS NULL OR a.doctor_name = $3)
     ORDER BY a.appointment_date, a.appointment_time`,
    [from, to, doctor || null],
  );
  res.json(rows.map(withTracking));
});

r.get('/availability', validate(z.object({ date, doctor: str(100).optional() }), 'query'), async (req, res) => {
  const doctors = await getSetting('doctors');
  const doctor = req.validQuery.doctor || doctors[0];
  res.json({ date: req.validQuery.date, doctor, ...(await availability(req.validQuery.date, doctor)) });
});

r.get('/:id', async (req, res) => res.json(withTracking(await getAppt(Number(req.params.id)))));

const createSchema = z.object({
  patient_id: z.coerce.number().int().positive().optional().nullable(),
  patient_name: str(120).optional(),
  mobile: mobile.optional(),
  email: optEmail,
  appointment_date: date,
  appointment_time: time,
  doctor_name: str(100).optional(),
  treatment: optStr(150),
  notes: optStr(1000),
  // No confirmation step: new appointments are Scheduled straight away. ('confirmed' from an old client is treated as scheduled.)
  status: z.preprocess((v) => (v === 'confirmed' || v === 'pending' ? 'scheduled' : v), z.enum(['scheduled', 'visited', 'not_visited', 'follow_up']).default('scheduled')),
  is_follow_up: z.boolean().optional(),
  send_sms: z.boolean().optional(),
});

r.post('/', validate(createSchema), async (req, res) => {
  const b = req.body;
  let patient = null;
  if (b.patient_id) {
    patient = await db.one('SELECT * FROM patients WHERE id = $1 AND deleted_at IS NULL', [b.patient_id]);
    if (!patient) throw httpError(400, 'Selected patient was not found.', { fields: { patient_id: 'Patient not found' } });
  } else if (!b.patient_name || !b.mobile) {
    throw httpError(400, 'Select a registered patient, or enter a name and mobile number.', { fields: { patient_id: 'Select a patient' } });
  }
  const doctors = await getSetting('doctors');
  const doctor = b.doctor_name && doctors.includes(b.doctor_name) ? b.doctor_name : doctors[0];
  // Past dates are allowed only to record a visit that already happened.
  const recordOnly = ['visited', 'not_visited'].includes(b.status);
  const err = await validateSlot(b.appointment_date, b.appointment_time, { allowPast: recordOnly });
  if (err) throw httpError(400, err, { fields: { appointment_time: err } });

  const appt = await db.tx(async (q) => {
    const { rows } = await q.query(
      `INSERT INTO appointments (patient_id, patient_name, mobile, email, appointment_date, appointment_time, doctor_name, treatment, notes, status, source, is_follow_up, created_by, status_changed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'admin',$11,$12, now()) RETURNING *`,
      [patient?.id || null, patient?.full_name || b.patient_name, patient?.mobile || b.mobile, patient?.email || b.email || null, b.appointment_date, b.appointment_time, doctor, b.treatment, b.notes, b.status, b.status === 'follow_up' || !!b.is_follow_up, req.user.id],
    );
    const a = rows[0];
    if (a.appointment_date > today() && !recordOnly) {
      await notify(q, {
        type: 'appointment_upcoming',
        title: 'Upcoming appointment booked',
        message: `${a.patient_name}${patient ? ` (${patient.patient_code})` : ''} · ${formatDate(a.appointment_date)} at ${formatTime12(a.appointment_time)}`,
        patientId: a.patient_id,
        appointmentId: a.id,
        dedupeKey: `upcoming:${a.id}`,
      });
    }
    await audit(q, req.user.id, 'create', 'appointment', a.id);
    return a;
  });
  if (b.send_sms !== false && ['confirmed', 'scheduled', 'follow_up'].includes(appt.status)) await sendAppointmentSms('confirmed', appt);
  res.status(201).json(withTracking(await getAppt(appt.id)));
});

r.put('/:id', validate(z.object({ treatment: optStr(150), notes: optStr(1000), doctor_name: str(100).optional(), email: optEmail })), async (req, res) => {
  const a = await getAppt(Number(req.params.id));
  const updated = await db.one(
    'UPDATE appointments SET treatment = $1, notes = $2, doctor_name = $3, email = $4, updated_at = now() WHERE id = $5 RETURNING *',
    [req.body.treatment ?? a.treatment, req.body.notes ?? a.notes, req.body.doctor_name || a.doctor_name, req.body.email ?? a.email, a.id],
  );
  await audit(null, req.user.id, 'update', 'appointment', a.id);
  res.json(withTracking(updated));
});

const statusSchema = z.object({
  // Staff mark the outcome directly; there is no confirm step. Rescheduling has its own endpoint.
  status: z.preprocess((v) => (v === 'confirmed' ? 'scheduled' : v), z.enum(['scheduled', 'visited', 'not_visited', 'cancelled', 'follow_up'], { message: 'Choose Visited, Not Visited, Cancelled or Rescheduled' })),
  note: optStr(500),
  send_sms: z.boolean().optional(),
  next_visit_date: optDate,
  next_visit_time: z.preprocess((v) => (v === '' ? undefined : v), time.optional()),
});

r.patch('/:id/status', validate(statusSchema), async (req, res) => {
  const a = await getAppt(Number(req.params.id));
  const b = req.body;
  if (a.status === 'rescheduled') throw httpError(400, 'This appointment was rescheduled. Update the new appointment instead.');
  if (b.status === 'visited' && a.appointment_date > today()) throw httpError(400, 'An appointment cannot be marked visited before its date.');
  const result = await db.tx(async (q) => {
    const notes = b.note ? [a.notes, `[${today()}] ${b.note}`].filter(Boolean).join('\n') : a.notes;
    const { rows } = await q.query('UPDATE appointments SET status = $1, notes = $2, status_changed_at = now(), updated_at = now() WHERE id = $3 RETURNING *', [b.status, notes, a.id]);
    let followUp = null;
    if (b.next_visit_date) {
      if (!a.patient_id) throw httpError(400, 'Register or link this patient before scheduling a follow-up.');
      const patient = (await q.query('SELECT * FROM patients WHERE id = $1', [a.patient_id])).rows[0];
      followUp = await createFollowUp(q, { patient, date: b.next_visit_date, time: b.next_visit_time, treatment: a.treatment, parentId: a.id, doctor: a.doctor_name, userId: req.user.id });
    }
    // Clear today's reminder once the visit is resolved.
    await q.query(`UPDATE notifications SET is_read = TRUE, read_at = now() WHERE appointment_id = $1 AND type IN ('appointment_today','new_booking') AND NOT is_read`, [a.id]);
    await audit(q, req.user.id, 'status', 'appointment', a.id, { from: a.status, to: b.status });
    return { appt: rows[0], followUp };
  });
  if (b.send_sms !== false && a.status !== b.status) {
    if (b.status === 'cancelled') await sendAppointmentSms('cancelled', result.appt);
  }
  if (result.followUp && b.send_sms !== false) await sendAppointmentSms('confirmed', result.followUp);
  res.json({ appointment: withTracking(await getAppt(a.id)), followUp: result.followUp ? withTracking(result.followUp) : null });
});

r.post('/:id/reschedule', validate(z.object({ appointment_date: date, appointment_time: time, doctor_name: str(100).optional(), note: optStr(500), send_sms: z.boolean().optional() })), async (req, res) => {
  const a = await getAppt(Number(req.params.id));
  if (['visited', 'cancelled', 'rescheduled'].includes(a.status)) throw httpError(400, `A ${a.status.replace('_', ' ')} appointment cannot be rescheduled.`);
  const b = req.body;
  const doctor = b.doctor_name || a.doctor_name;
  const err = await validateSlot(b.appointment_date, b.appointment_time);
  if (err) throw httpError(400, err, { fields: { appointment_time: err } });
  const created = await db.tx(async (q) => {
    // Free the old slot first so the unique slot index allows moving within the same day.
    await q.query(`UPDATE appointments SET status = 'rescheduled', status_changed_at = now(), updated_at = now() WHERE id = $1`, [a.id]);
    const newStatus = a.is_follow_up ? 'follow_up' : 'scheduled';
    const { rows } = await q.query(
      `INSERT INTO appointments (patient_id, patient_name, mobile, email, appointment_date, appointment_time, doctor_name, treatment, notes, message, status, source, is_follow_up, parent_appointment_id, created_by, status_changed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now()) RETURNING *`,
      [a.patient_id, a.patient_name, a.mobile, a.email, b.appointment_date, b.appointment_time, doctor, a.treatment, [a.notes, b.note && `Rescheduled: ${b.note}`].filter(Boolean).join('\n') || null, a.message, newStatus, a.source, a.is_follow_up, a.parent_appointment_id || a.id, req.user.id],
    );
    await q.query('UPDATE appointments SET rescheduled_to_id = $1 WHERE id = $2', [rows[0].id, a.id]);
    await q.query(`UPDATE notifications SET is_read = TRUE, read_at = now() WHERE appointment_id = $1 AND NOT is_read`, [a.id]);
    await audit(q, req.user.id, 'reschedule', 'appointment', a.id, { to: rows[0].id, date: b.appointment_date, time: b.appointment_time });
    return rows[0];
  });
  if (b.send_sms !== false) await sendAppointmentSms('rescheduled', created);
  res.json(withTracking(await getAppt(created.id)));
});

r.post('/:id/link-patient', validate(z.object({ patient_id: z.coerce.number().int().positive() })), async (req, res) => {
  const a = await getAppt(Number(req.params.id));
  const p = await db.one('SELECT * FROM patients WHERE id = $1 AND deleted_at IS NULL', [req.body.patient_id]);
  if (!p) throw httpError(404, 'Patient not found');
  await db.query('UPDATE appointments SET patient_id = $1, updated_at = now() WHERE id = $2', [p.id, a.id]);
  await audit(null, req.user.id, 'link_patient', 'appointment', a.id, { patient_id: p.id });
  res.json(withTracking(await getAppt(a.id)));
});

export default r;
