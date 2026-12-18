import cron from 'node-cron';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { getSetting } from './settings.js';
import { sendAppointmentSms } from './sms.js';
import { today, addDays, formatDate, formatTime12 } from './time.js';

export async function notify(q, { type, title, message = '', patientId = null, appointmentId = null, priority = 'normal', dedupeKey = null }) {
  await (q || db).query(
    `INSERT INTO notifications (type, title, message, patient_id, appointment_id, priority, dedupe_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (dedupe_key) DO NOTHING`,
    [type, title, message, patientId, appointmentId, priority, dedupeKey],
  );
}

const who = (a) => `${a.patient_name}${a.patient_code ? ` (${a.patient_code})` : ''}`;
const APPT_SELECT = `SELECT a.*, p.patient_code FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id`;

let running = false;

/**
 * Date-based processing. Runs on a schedule on the server (not only when someone opens the dashboard):
 * marks missed appointments overdue and raises today's, tomorrow's, follow-up and payment notifications.
 * Every notification has a dedupe key, so running this repeatedly never creates duplicates.
 */
export async function processDateNotifications() {
  if (running) return;
  running = true;
  try {
    const t = today();
    const tomorrow = addDays(t, 1);

    // 1. Appointments whose date has passed without being marked visited become Overdue.
    const missed = await db.many(
      `UPDATE appointments SET status = 'overdue', status_changed_at = now(), updated_at = now()
       WHERE appointment_date < $1 AND status IN ('scheduled','confirmed','follow_up')
       RETURNING id`,
      [t],
    );
    for (const { id } of missed) {
      const a = await db.one(`${APPT_SELECT} WHERE a.id = $1`, [id]);
      await notify(null, {
        type: a.is_follow_up ? 'follow_up_missed' : 'missed_appointment',
        title: a.is_follow_up ? 'Missed follow-up visit' : 'Missed appointment',
        message: `${who(a)} did not attend on ${formatDate(a.appointment_date)} at ${formatTime12(a.appointment_time)}${a.treatment ? ` for ${a.treatment}` : ''}.`,
        patientId: a.patient_id,
        appointmentId: a.id,
        priority: 'high',
        dedupeKey: `missed:${a.id}`,
      });
    }

    // 2. Appointments due today.
    const todays = await db.many(
      `${APPT_SELECT} WHERE a.appointment_date = $1 AND a.status IN ('pending','scheduled','confirmed','follow_up') ORDER BY a.appointment_time`,
      [t],
    );
    for (const a of todays) {
      await notify(null, {
        type: 'appointment_today',
        title: a.is_follow_up ? 'Follow-up due today' : 'Appointment today',
        message: `${who(a)} at ${formatTime12(a.appointment_time)}${a.treatment ? ` · ${a.treatment}` : ''}${a.status === 'pending' ? ' · not yet confirmed' : ''}`,
        patientId: a.patient_id,
        appointmentId: a.id,
        priority: 'high',
        dedupeKey: `today:${a.id}:${t}`,
      });
    }

    // 3. Reminders for tomorrow (and optional SMS reminder to the patient).
    const sms = await getSetting('sms');
    const tomorrows = await db.many(
      `${APPT_SELECT} WHERE a.appointment_date = $1 AND a.status IN ('scheduled','confirmed','follow_up')`,
      [tomorrow],
    );
    for (const a of tomorrows) {
      const { rowCount } = await db.query(
        `INSERT INTO notifications (type, title, message, patient_id, appointment_id, priority, dedupe_key)
         VALUES ('appointment_reminder', 'Appointment tomorrow', $1, $2, $3, 'normal', $4) ON CONFLICT (dedupe_key) DO NOTHING`,
        [`${who(a)} at ${formatTime12(a.appointment_time)} on ${formatDate(a.appointment_date)}`, a.patient_id, a.id, `reminder:${a.id}:${a.appointment_date}`],
      );
      if (rowCount && sms?.sendReminders) await sendAppointmentSms('reminder', a);
    }

    // 4. Recommended next visits that are due (from treatment records).
    const dueFollowUps = await db.many(
      `SELECT t.id, t.next_visit_date, t.treatment_name, p.id AS patient_id, p.full_name, p.patient_code
       FROM patient_treatments t JOIN patients p ON p.id = t.patient_id AND p.deleted_at IS NULL
       WHERE t.next_visit_date IS NOT NULL AND t.next_visit_date <= $1 AND t.next_visit_date >= $2`,
      [t, addDays(t, -30)],
    );
    for (const f of dueFollowUps) {
      await notify(null, {
        type: 'follow_up_due',
        title: f.next_visit_date === t ? 'Follow-up due today' : 'Follow-up overdue',
        message: `${f.full_name} (${f.patient_code}) · recommended next visit ${formatDate(f.next_visit_date)} after ${f.treatment_name}`,
        patientId: f.patient_id,
        priority: f.next_visit_date === t ? 'normal' : 'high',
        dedupeKey: `followup:${f.id}:${f.next_visit_date === t ? 'due' : 'overdue'}`,
      });
    }

    // 5. Invoices past their due date that still have a balance.
    const overdueInvoices = await db.many(
      `SELECT i.id, i.invoice_number, i.due_date, i.total, p.id AS patient_id, p.full_name, p.patient_code,
              i.total - COALESCE((SELECT SUM(amount) FROM payments WHERE invoice_id = i.id AND status = 'success'), 0) AS balance
       FROM invoices i JOIN patients p ON p.id = i.patient_id
       WHERE i.status <> 'cancelled' AND i.due_date IS NOT NULL AND i.due_date < $1`,
      [t],
    );
    for (const inv of overdueInvoices.filter((i) => i.balance > 0.009)) {
      await notify(null, {
        type: 'payment_pending',
        title: 'Payment overdue',
        message: `${inv.full_name} (${inv.patient_code}) · ₹${inv.balance.toFixed(2)} pending on ${inv.invoice_number}, due ${formatDate(inv.due_date)}`,
        patientId: inv.patient_id,
        priority: 'normal',
        dedupeKey: `payment:${inv.id}:${inv.due_date}`,
      });
    }
  } catch (err) {
    console.error('[notifications] processing failed:', err);
  } finally {
    running = false;
  }
}

// Serverless hosts (Vercel) have no always-on process for node-cron, so date-based notifications are
// also refreshed when staff use the app (at most every 10 minutes) and by the daily Vercel cron below.
let lastRun = 0;
export function refreshNotificationsIfStale() {
  if (Date.now() - lastRun < 10 * 60 * 1000) return;
  lastRun = Date.now();
  processDateNotifications().catch((e) => console.error('[notifications]', e.message));
}

export function startScheduler() {
  processDateNotifications();
  // Every 10 minutes, plus just after midnight clinic time so the new day is picked up immediately.
  cron.schedule('*/10 * * * *', processDateNotifications, { timezone: config.timezone });
  cron.schedule('1 0 * * *', processDateNotifications, { timezone: config.timezone });
}
