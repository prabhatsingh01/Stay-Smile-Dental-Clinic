import { httpError } from '../middleware/index.js';
import { getSetting } from './settings.js';
import { slotsForDate, validateSlot } from './hours.js';
import { notify } from './notifications.js';
import { today, formatDate, formatTime12 } from './time.js';

/** Follow-up tracking state shown next to every appointment. */
export function tracking(a) {
  const t = today();
  if (a.status === 'visited') return 'completed';
  if (a.status === 'cancelled') return 'cancelled';
  if (a.status === 'rescheduled') return 'rescheduled';
  if (a.status === 'not_visited' || a.status === 'overdue') return 'overdue';
  if (a.appointment_date > t) return 'upcoming';
  if (a.appointment_date === t) return 'due_today';
  return 'overdue';
}

export const withTracking = (a) => (a ? { ...a, tracking: tracking(a) } : a);

/** First free slot for the doctor on a date, or null. */
export async function firstFreeSlot(q, dateStr, doctor) {
  const hours = await getSetting('hours');
  const { open, slots } = slotsForDate(hours, dateStr);
  if (!open) return null;
  const { rows } = await q.query(
    `SELECT to_char(appointment_time,'HH24:MI') AS t FROM appointments
     WHERE appointment_date = $1 AND doctor_name = $2 AND status IN ('pending','scheduled','confirmed','follow_up')`,
    [dateStr, doctor],
  );
  const taken = new Set(rows.map((r) => r.t));
  return slots.find((s) => !taken.has(s)) || null;
}

/**
 * Creates the follow-up appointment for a recommended next visit.
 * Uses the requested time when given, otherwise the first free slot that day.
 */
export async function createFollowUp(q, { patient, date, time, treatment, parentId = null, doctor, userId }) {
  if (date <= today()) throw httpError(400, 'The next visit date must be after today.', { fields: { next_visit_date: 'Choose a future date' } });
  const doc = doctor || (await getSetting('doctors'))[0];
  let slot = time;
  if (slot) {
    const err = await validateSlot(date, slot);
    if (err) throw httpError(400, `Follow-up: ${err}`, { fields: { next_visit_time: err } });
  } else {
    slot = await firstFreeSlot(q, date, doc);
    if (!slot) throw httpError(400, `The clinic has no free slot on ${formatDate(date)}. Please choose another next visit date.`, { fields: { next_visit_date: 'No free slot on this date' } });
  }
  const { rows } = await q.query(
    `INSERT INTO appointments (patient_id, patient_name, mobile, email, appointment_date, appointment_time, doctor_name, treatment, notes,
                               status, source, is_follow_up, parent_appointment_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'follow_up','follow_up',TRUE,$10,$11) RETURNING *`,
    [patient.id, patient.full_name, patient.mobile, patient.email, date, slot, doc, treatment ? `Follow-up: ${treatment}` : 'Follow-up visit', 'Recommended next visit', parentId, userId],
  );
  const appt = rows[0];
  await notify(q, {
    type: 'follow_up_scheduled',
    title: 'Follow-up scheduled',
    message: `${patient.full_name} (${patient.patient_code}) · ${formatDate(date)} at ${formatTime12(slot)}`,
    patientId: patient.id,
    appointmentId: appt.id,
    dedupeKey: `fu-created:${appt.id}`,
  });
  return appt;
}
