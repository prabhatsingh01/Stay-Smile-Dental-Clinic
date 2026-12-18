import { db } from '../db/index.js';

const session = (start, end) => ({ start, end });
const openDay = () => ({ open: true, note: '', sessions: [session('10:00', '13:30'), session('17:00', '21:00')] });

export const DEFAULT_SETTINGS = {
  clinic: {
    name: 'Stay Smile Dental Care',
    doctor: 'Dr. Bandana Kumari',
    category: 'Dental Clinic',
    address: 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III, Gharoli, Delhi – 110096, India',
    phone: '+918076536165',
    phoneDisplay: '080765 36165',
    // Second clinic number (added Dec 2026). Both numbers are shown on the website as tel: links.
    phone2: '+919555405839',
    phone2Display: '95554 05839',
    email: '',
    // Left empty on purpose: set it only after the clinic confirms which number is on WhatsApp.
    whatsapp: '',
    mapQuery: 'Stay Smile Dental Care, A-630, Hanuman Mandir Road, GD Colony, Mayur Vihar Phase III, Delhi 110096',
    rating: { value: 4.7, count: 95, verified: false, googleUrl: '' },
    social: { facebook: '', instagram: '', youtube: '', x: '', linkedin: '' },
  },
  hours: {
    slotMinutes: 30,
    // 0 = Sunday ... 6 = Saturday
    days: {
      0: openDay(),
      1: { open: false, note: 'Please call to confirm availability.', sessions: [] },
      2: openDay(),
      3: openDay(),
      4: openDay(),
      5: openDay(),
      6: openDay(),
    },
    closedDates: [], // YYYY-MM-DD holidays
    maxDaysAhead: 60,
  },
  doctor: {
    name: 'Dr. Bandana Kumari',
    photo: '',
    qualifications: '',
    specialization: '',
    experience: '',
    registrationNumber: '',
    bio: 'Dr. Bandana Kumari leads Stay Smile Dental Care in Mayur Vihar Phase III, Delhi, where she looks after patients and families with personalised, patient-focused dental care.',
    philosophy:
      'Every patient deserves to understand their treatment. We take time to explain the options, answer questions and plan care that suits each person’s needs and comfort.',
    consultation: 'Consultations are by appointment. Please book online or call the clinic to choose a convenient time.',
  },
  doctors: ['Dr. Bandana Kumari'],
  sms: {
    enabled: true,
    booking:
      'Dear {name}, your appointment at Stay Smile Dental Care is scheduled for {date} at {time}. To change it, please call {phone}.',
    confirmed: 'Dear {name}, your appointment at Stay Smile Dental Care is confirmed for {date} at {time}. Ph: {phone}',
    rescheduled: 'Dear {name}, your appointment at Stay Smile Dental Care has been rescheduled to {date} at {time}. Ph: {phone}',
    cancelled: 'Dear {name}, your appointment at Stay Smile Dental Care on {date} at {time} has been cancelled. Please call {phone} to rebook.',
    reminder: 'Reminder: Dear {name}, you have an appointment at Stay Smile Dental Care on {date} at {time}. Ph: {phone}',
    sendReminders: false,
  },
  seo: {
    titleSuffix: 'Stay Smile Dental Care | Dentist in Mayur Vihar Phase III, Delhi',
    description:
      'Stay Smile Dental Care with Dr. Bandana Kumari in Mayur Vihar Phase III, Delhi. Root canal treatment, fillings, extractions, dentures, crowns, braces and implants. Book an appointment online.',
  },
};

const PUBLIC_KEYS = ['clinic', 'hours', 'doctor', 'doctors', 'seo'];

// Settings are small and change rarely, so they are cached in memory after start-up.
// This also keeps settings reads out of open database transactions.
let cache = null;

async function load() {
  const rows = await db.many('SELECT key, value FROM settings');
  cache = { ...DEFAULT_SETTINGS };
  // Only known keys are cached: private rows such as the encrypted SMTP settings never reach the settings API.
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) cache[r.key] = r.value;
  return cache;
}

export async function seedSettings() {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, JSON.stringify(value)]);
  }
  // Add the second clinic number to a saved clinic profile that predates it.
  await db.query(
    `UPDATE settings SET value = value || jsonb_build_object('phone2', $1::text, 'phone2Display', $2::text) WHERE key = 'clinic' AND NOT (value ? 'phone2')`,
    [DEFAULT_SETTINGS.clinic.phone2, DEFAULT_SETTINGS.clinic.phone2Display],
  );
  // Appointment confirmation was removed from the workflow (Dec 2026): replace the old booking text if it was never customised.
  await db.query(
    `UPDATE settings SET value = jsonb_set(value, '{booking}', to_jsonb($1::text)) WHERE key = 'sms' AND value->>'booking' = $2`,
    [DEFAULT_SETTINGS.sms.booking, 'Dear {name}, thank you for contacting Stay Smile Dental Care. We have received your appointment request for {date} at {time}. Our team will call you to confirm. Ph: {phone}'],
  );
  await load();
}

export async function getSetting(key) {
  return structuredClone((cache || (await load()))[key] ?? DEFAULT_SETTINGS[key]);
}

export async function getAllSettings({ publicOnly = false } = {}) {
  const out = structuredClone(cache || (await load()));
  if (!publicOnly) return out;
  return Object.fromEntries(PUBLIC_KEYS.map((k) => [k, out[k]]));
}

export async function setSetting(key, value) {
  if (!(key in DEFAULT_SETTINGS)) throw Object.assign(new Error(`Unknown setting ${key}`), { status: 400 });
  await db.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
  if (cache) cache[key] = value;
  return value;
}
