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
import { getPublicRating } from '../services/googleRating.js';
import { str, optStr, date, time, mobile, optEmail } from './schemas.js';
import { contactSchema, submitEnquiry } from './enquiries.js';

const r = Router();
const formLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests from this device. Please call the clinic instead.' } });

r.get('/settings', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await getAllSettings({ publicOnly: true }));
});

// Live Google rating and review count (cached on the server; the Google API key never reaches the browser).
r.get('/rating', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=600');
  res.json(await getPublicRating());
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

// Contact Us form: saved first, then emailed to the admin (routes/enquiries.js). A short burst limit per device on top
// of the hourly form limit stops floods without bothering real visitors.
const contactBurst = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'You have sent several messages in a few minutes. Please wait a little, or call the clinic.' } });
r.post('/contact', contactBurst, formLimiter, validate(contactSchema), submitEnquiry);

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
