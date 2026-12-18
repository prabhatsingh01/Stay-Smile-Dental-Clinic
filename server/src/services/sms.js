import { config } from '../config.js';
import { db } from '../db/index.js';
import { getSetting } from './settings.js';
import { formatDate, formatTime12 } from './time.js';

import { normalizeMobile } from './phone.js';

export { normalizeMobile };

async function sendViaProvider(to10, message) {
  const s = config.sms;
  switch (s.provider) {
    case 'fast2sms': {
      if (!s.fast2smsKey) throw new Error('FAST2SMS_API_KEY is not set');
      const r = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: s.fast2smsKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: 'q', message, language: 'english', flash: 0, numbers: to10 }),
      });
      const text = await r.text();
      if (!r.ok || /"return"\s*:\s*false/.test(text)) throw new Error(text.slice(0, 300));
      return text.slice(0, 300);
    }
    case 'msg91': {
      if (!s.msg91AuthKey || !s.msg91TemplateId) throw new Error('MSG91_AUTH_KEY and MSG91_TEMPLATE_ID must be set');
      const r = await fetch('https://control.msg91.com/api/v5/flow', {
        method: 'POST',
        headers: { authkey: s.msg91AuthKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ template_id: s.msg91TemplateId, short_url: '0', recipients: [{ mobiles: `91${to10}`, message }] }),
      });
      const text = await r.text();
      if (!r.ok) throw new Error(text.slice(0, 300));
      return text.slice(0, 300);
    }
    case 'twilio': {
      if (!s.twilioSid || !s.twilioToken || !s.twilioFrom) throw new Error('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM must be set');
      const body = new URLSearchParams({ To: `+91${to10}`, From: s.twilioFrom, Body: message });
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${s.twilioSid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${s.twilioSid}:${s.twilioToken}`).toString('base64')}` },
        body,
      });
      const text = await r.text();
      if (!r.ok) throw new Error(text.slice(0, 300));
      return text.slice(0, 300);
    }
    default:
      return 'SMS provider not configured: message logged only';
  }
}

/** Sends a text message and records the attempt. Never throws: SMS failure must not break a booking. */
export async function sendSms(to, message, context = '') {
  const to10 = normalizeMobile(to);
  const provider = config.sms.provider;
  let status = 'sent';
  let response = '';
  try {
    if (!to10) throw new Error('Invalid mobile number');
    response = await sendViaProvider(to10, message);
    if (provider === 'log') status = 'logged';
  } catch (err) {
    status = 'failed';
    response = err.message;
    console.warn('[sms] failed:', err.message);
  }
  await db
    .query('INSERT INTO sms_logs (to_number, message, provider, status, response, context) VALUES ($1,$2,$3,$4,$5,$6)', [
      to10 || String(to),
      message,
      provider,
      status,
      response,
      context,
    ])
    .catch(() => {});
  return { status, response };
}

/** Sends one of the configured appointment templates (booking, confirmed, rescheduled, cancelled, reminder). */
export async function sendAppointmentSms(kind, appt) {
  const [sms, clinic] = await Promise.all([getSetting('sms'), getSetting('clinic')]);
  if (!sms?.enabled || !sms[kind]) return { status: 'skipped' };
  const text = sms[kind]
    .replaceAll('{name}', appt.patient_name)
    .replaceAll('{date}', formatDate(appt.appointment_date))
    .replaceAll('{time}', formatTime12(appt.appointment_time))
    .replaceAll('{phone}', clinic.phoneDisplay)
    .replaceAll('{clinic}', clinic.name);
  return sendSms(appt.mobile, text, `appointment:${appt.id}:${kind}`);
}
