import { Router } from 'express';
import { db } from '../db/index.js';
import { withTracking } from '../services/appointments.js';
import { listPayments } from './payments.js';
import { today, addDays } from '../services/time.js';

const r = Router();
const IST_DATE = `(paid_at AT TIME ZONE 'Asia/Kolkata')::date`;
const OPEN = `('pending','scheduled','confirmed','follow_up')`;

/**
 * The main dashboard is about clinic operations and is the same for admins and staff.
 * Its only money figures are operational (today's collection, patient balances, recent payments).
 * Revenue, monthly/yearly totals and payment-method analytics live in the admin-only Payments & Analytics API.
 */
r.get('/', async (_req, res) => {
  const t = today();
  const week = addDays(t, 7);
  const monthStart = `${t.slice(0, 8)}01`;
  const APPT = `SELECT a.*, p.patient_code FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id`;

  const [stats, money, outstanding] = await Promise.all([
    db.one(
      `SELECT
        (SELECT COUNT(*)::int FROM patients WHERE deleted_at IS NULL) AS total_patients,
        (SELECT COUNT(*)::int FROM patients WHERE deleted_at IS NULL AND registration_date >= $2::date) AS new_patients_month,
        (SELECT COUNT(*)::int FROM patients WHERE deleted_at IS NULL AND registration_date = $1::date) AS new_patients_today,
        (SELECT COUNT(*)::int FROM appointments WHERE appointment_date = $1 AND status NOT IN ('cancelled','rescheduled')) AS today_appointments,
        (SELECT COUNT(*)::int FROM appointments WHERE appointment_date > $1 AND status IN ${OPEN}) AS upcoming_appointments,
        (SELECT COUNT(*)::int FROM appointments WHERE appointment_date = $1 AND status = 'visited') AS today_visits,
        (SELECT COUNT(*)::int FROM appointments WHERE appointment_date <= $1 AND status IN ('pending','scheduled','confirmed','follow_up','overdue')) AS pending_appointments,
        (SELECT COUNT(DISTINCT patient_id)::int FROM appointments
           WHERE patient_id IS NOT NULL AND is_follow_up AND (status IN ('overdue','not_visited') OR (status = 'follow_up' AND appointment_date <= $3))) AS follow_up_patients`,
      [t, monthStart, week],
    ),
    db.one(`SELECT COALESCE(SUM(amount),0) AS collection, COUNT(*)::int AS count FROM payments WHERE status = 'success' AND ${IST_DATE} = $1::date`, [t]),
    db.one(
      `SELECT COALESCE(SUM(bal),0) AS amount, COUNT(DISTINCT patient_id)::int AS patients FROM (
         SELECT i.patient_id, i.total - COALESCE((SELECT SUM(amount) FROM payments y WHERE y.invoice_id = i.id AND y.status='success'),0) AS bal
         FROM invoices i WHERE i.status <> 'cancelled') x WHERE bal > 0.009`,
    ),
  ]);

  const [todayList, upcomingList, pendingList, recentPatients, followUps, recentTransactions, activity] = await Promise.all([
    db.many(`${APPT} WHERE a.appointment_date = $1 AND a.status <> 'rescheduled' ORDER BY a.appointment_time`, [t]),
    db.many(`${APPT} WHERE a.appointment_date > $1 AND a.status IN ${OPEN} ORDER BY a.appointment_date, a.appointment_time LIMIT 10`, [t]),
    // Appointments whose time has come but that are not yet marked Visited / Not Visited / Cancelled.
    db.many(`${APPT} WHERE a.appointment_date <= $1 AND a.status IN ('pending','scheduled','confirmed','follow_up','overdue') ORDER BY a.appointment_date DESC, a.appointment_time LIMIT 10`, [t]),
    db.many('SELECT id, patient_code, full_name, mobile, age, gender, registration_date FROM patients WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 8'),
    db.many(
      `${APPT} WHERE a.is_follow_up AND a.patient_id IS NOT NULL AND (a.status IN ('overdue','not_visited') OR (a.status = 'follow_up' AND a.appointment_date <= $1))
       ORDER BY a.appointment_date LIMIT 10`,
      [week],
    ),
    listPayments({ from: addDays(t, -6), to: t }, { limit: 8 }).then((x) => x.rows),
    // Today's patient activity across modules, newest first.
    db.many(
      `SELECT * FROM (
         SELECT 'registration' AS type, p.created_at AS at, p.id AS patient_id, p.full_name, p.patient_code, 'Registered as a new patient' AS detail
           FROM patients p WHERE p.deleted_at IS NULL AND (p.created_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
         UNION ALL
         SELECT 'visit', COALESCE(a.status_changed_at, a.updated_at), a.patient_id, a.patient_name, p.patient_code,
                CASE a.status WHEN 'visited' THEN 'Marked visited' WHEN 'not_visited' THEN 'Marked not visited' WHEN 'cancelled' THEN 'Appointment cancelled' END
                  || COALESCE(' · ' || a.treatment, '')
           FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id
           WHERE a.status IN ('visited','not_visited','cancelled') AND (COALESCE(a.status_changed_at, a.updated_at) AT TIME ZONE 'Asia/Kolkata')::date = $1::date
         UNION ALL
         SELECT 'appointment', a.created_at, a.patient_id, a.patient_name, p.patient_code,
                'Appointment booked for ' || to_char(a.appointment_date, 'DD Mon') || ' ' || to_char(a.appointment_time, 'HH12:MI AM') || CASE WHEN a.source = 'website' THEN ' (online)' ELSE '' END
           FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id
           WHERE (a.created_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date AND a.status <> 'rescheduled'
         UNION ALL
         SELECT 'treatment', t.created_at, t.patient_id, p.full_name, p.patient_code, 'Treatment: ' || t.treatment_name || COALESCE(' · tooth ' || t.tooth_number, '')
           FROM patient_treatments t JOIN patients p ON p.id = t.patient_id WHERE (t.created_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
         UNION ALL
         SELECT 'invoice', i.created_at, i.patient_id, p.full_name, p.patient_code, 'Invoice ' || i.invoice_number || ' created'
           FROM invoices i JOIN patients p ON p.id = i.patient_id WHERE (i.created_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
         UNION ALL
         SELECT 'payment', y.paid_at, y.patient_id, p.full_name, p.patient_code, 'Payment received · ' || y.receipt_number
           FROM payments y JOIN patients p ON p.id = y.patient_id WHERE y.status = 'success' AND (y.paid_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
       ) x WHERE x.detail IS NOT NULL ORDER BY x.at DESC LIMIT 25`,
      [t],
    ),
  ]);

  res.json({
    today: t,
    stats,
    finance: {
      today_collection: money.collection,
      payments_today: money.count,
      outstanding_balance: outstanding.amount,
      patients_with_balance: outstanding.patients,
    },
    lists: {
      today: todayList.map(withTracking),
      upcoming: upcomingList.map(withTracking),
      pending: pendingList.map(withTracking),
      recentPatients,
      followUps: followUps.map(withTracking),
      recentTransactions,
      activity,
    },
  });
});

export default r;
