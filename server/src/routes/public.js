import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/index.js';
import { validate, httpError } from '../middleware/index.js';
import { getAllSettings, getSetting } from '../services/settings.js';
import { availability, validateSlot } from '../services/hours.js';
import { notify } from '../services/notifications.js';
import { sendAppointmentSms } from '../services/sms.js';
import { formatDate, formatTime12 } from '../services/time.js';
import { str, optStr, date, time, mobile, optEmail } from './schemas.js';

const r = Router();
const formLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests from this device. Please call the clinic instead.' } });

r.get('/settings', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await getAllSettings({ publicOnly: true }));
});

r.get('/availability', validate(z.object({ date, doctor: str(100).optional() }), 'query'), async (req, res) => {
  const doctors = await getSetting('doctors');
  const doctor = req.validQuery.doctor && doctors.includes(req.validQuery.doctor) ? req.validQuery.doctor : doctors[0];
  res.json({ date: req.validQuery.date, doctor, ...(await availability(req.validQuery.date, doctor)) });
});

const bookingSchema = z.object({
  name: str(100).min(2, 'Please enter the patient’s name'),
  mobile,
  email: optEmail,
  treatment: str(120).min(2, 'Please select a treatment'),
  date,
  time,
  message: optStr(1000),
  website: z.string().max(0).optional(), // honeypot: real visitors never fill this
});

r.post('/appointments', formLimiter, validate(bookingSchema), async (req, res) => {
  const b = req.body;
  const slotError = await validateSlot(b.date, b.time);
  if (slotError) throw httpError(400, slotError, { fields: { time: slotError } });
  const doctor = (await getSetting('doctors'))[0];

  const appt = await db.tx(async (q) => {
    const { rows } = await q.query(
      `INSERT INTO appointments (patient_name, mobile, email, appointment_date, appointment_time, doctor_name, treatment, message, status, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'scheduled','website') RETURNING *`,
      [b.name, b.mobile, b.email, b.date, b.time, doctor, b.treatment, b.message],
    );
    const a = rows[0];
    await notify(q, {
      type: 'new_booking',
      title: 'New online appointment',
      message: `${a.patient_name} (${a.mobile}) booked ${a.treatment} on ${formatDate(a.appointment_date)} at ${formatTime12(a.appointment_time)} (scheduled).`,
      appointmentId: a.id,
      priority: 'high',
      dedupeKey: `booking:${a.id}`,
    });
    return a;
  });

  // Acknowledgement text to the patient. The appointment stays "Requested" until the clinic confirms it.
  const sms = await sendAppointmentSms('booking', appt);
  res.status(201).json({
    id: appt.id,
    status: appt.status,
    date: appt.appointment_date,
    time: appt.appointment_time,
    smsStatus: sms.status,
    message: 'Thank you! Your appointment request has been received. Our team will call you to confirm the time.',
  });
});

r.post(
  '/contact',
  formLimiter,
  validate(z.object({ name: str(100).min(2, 'Please enter your name'), phone: mobile, email: optEmail, subject: optStr(150), message: str(2000).min(5, 'Please enter a message'), website: z.string().max(0).optional() })),
  async (req, res) => {
    const c = req.body;
    const row = await db.one('INSERT INTO contact_messages (name, phone, email, subject, message) VALUES ($1,$2,$3,$4,$5) RETURNING id', [c.name, c.phone, c.email, c.subject, c.message]);
    await notify(null, { type: 'contact_message', title: 'New contact enquiry', message: `${c.name} (${c.phone}): ${c.message.slice(0, 120)}`, dedupeKey: `contact:${row.id}` });
    res.status(201).json({ ok: true, message: 'Thank you for reaching out. Our team will get back to you soon.' });
  },
);

r.get('/gallery', async (_req, res) => {
  res.json(await db.many('SELECT id, url, category, caption FROM gallery_images ORDER BY sort_order, id'));
});

r.get('/testimonials', async (_req, res) => {
  res.json(
    await db.many(
      `SELECT id, author_name, rating, content, source, source_url, review_date FROM testimonials
       WHERE published AND verified ORDER BY review_date DESC NULLS LAST, id DESC`,
    ),
  );
});

export default r;
