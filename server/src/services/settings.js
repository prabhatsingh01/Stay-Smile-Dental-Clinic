import { db } from '../db/index.js';

const session = (start, end) => ({ start, end });
const openDay = () => ({ open: true, note: '', sessions: [session('10:00', '13:30'), session('17:00', '21:00')] });

export const DEFAULT_SETTINGS = {
  clinic: {
    name: 'Stay Smile Dental Care',
    doctor: 'Dr. Bandana Kumari',
    category: 'Dental Clinic',
    address: 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III, Delhi – 110096, India',
    // Primary number first. The two numbers were swapped in Dec 2026 (Update 3) at the clinic's request, and the
    // first one is written exactly as 09555405839 since Update 4. Phone numbers are always strings (never numbers),
    // so the leading zero is kept. Both numbers are shown on the website as tel: links, in this order.
    phone: '09555405839',
    phoneDisplay: '09555405839',
    phone2: '+918076536165',
    phone2Display: '080765 36165',
    email: '',
    // Clinic administrator's email: the admin account's login and reset address, Reply-To on emails sent to patients,
    // and where new Contact Us enquiries are emailed.
    adminEmail: 'drvandanamishra24@gmail.com',
    // Also email new enquiries to every active staff account (off by default; staff always see them in the dashboard).
    enquiryNotifyStaff: false,
    // Left empty on purpose: set it only after the clinic confirms which number is on WhatsApp.
    whatsapp: '',
    mapQuery: 'Stay Smile Dental Care, A-630, Hanuman Mandir Road, GD Colony, Mayur Vihar Phase III, Delhi 110096',
    rating: { value: 4.7, count: 95, verified: false, googleUrl: '' },
    social: { facebook: '', instagram: '', youtube: '', x: '', linkedin: '' },
  },
  hours: {
    // Fixed at 10 minutes since Update 5 (see APPOINTMENT_INTERVAL_MINUTES in hours.js); kept so older clients read it.
    slotMinutes: 10,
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
  // Appointment slots are always 10 minutes apart, whatever an older saved setting says.
  if (cache.hours) cache.hours = { ...cache.hours, slotMinutes: 10 };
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
  // Update 3 (Dec 2026): swap the two clinic numbers, once. Only a profile still in the original order is changed,
  // so this never undoes a later edit made in Settings.
  await db.query(
    `UPDATE settings SET value = value || jsonb_build_object('phone', $1::text, 'phoneDisplay', $2::text, 'phone2', $3::text, 'phone2Display', $4::text)
     WHERE key = 'clinic' AND value->>'phone' = '+918076536165' AND value->>'phone2' = '+919555405839'
       AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'migration_phone_swap')`,
    [DEFAULT_SETTINGS.clinic.phone, DEFAULT_SETTINGS.clinic.phoneDisplay, DEFAULT_SETTINGS.clinic.phone2, DEFAULT_SETTINGS.clinic.phone2Display].map(String),
  );
  await db.query(`INSERT INTO settings (key, value) VALUES ('migration_phone_swap', to_jsonb(now()::text)) ON CONFLICT (key) DO NOTHING`);
  await db.query(
    `UPDATE settings SET value = value || jsonb_build_object('adminEmail', $1::text) WHERE key = 'clinic' AND NOT (value ? 'adminEmail')`,
    [DEFAULT_SETTINGS.clinic.adminEmail],
  );
  await migrateUpdate4Contact();
  // Appointment confirmation was removed from the workflow (Dec 2026): replace the old booking text if it was never customised.
  await db.query(
    `UPDATE settings SET value = jsonb_set(value, '{booking}', to_jsonb($1::text)) WHERE key = 'sms' AND value->>'booking' = $2`,
    [DEFAULT_SETTINGS.sms.booking, 'Dear {name}, thank you for contacting Stay Smile Dental Care. We have received your appointment request for {date} at {time}. Our team will call you to confirm. Ph: {phone}'],
  );
  await load();
}

// Update 4 (Dec 2026), at the clinic's request:
//  - the number 95554 05839 is written exactly as 09555405839 (as a string, so the leading zero stays);
//  - the word "Gharoli" is removed from the address; the rest of the address is kept as it is.
// Runs once (marker row migration_update4_contact), so a later edit made in Settings is never overwritten.
const OLD_NUMBER = /(?<!\d)(?:\+?91[\s-]?)?95554[\s-]?05839(?!\d)/g;
export const NEW_NUMBER = '09555405839';
export const withoutGharoli = (s) =>
  String(s)
    .replace(/\s*,\s*Gharoli\b/gi, '')
    .replace(/\bGharoli\b\s*,?\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
function deepFix(v) {
  if (typeof v === 'string') return withoutGharoli(v.replace(OLD_NUMBER, NEW_NUMBER));
  if (Array.isArray(v)) return v.map(deepFix);
  // The WhatsApp number is left exactly as the clinic entered it (it is changed only when the clinic confirms it).
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'whatsapp' ? x : deepFix(x)]));
  return v;
}
async function migrateUpdate4Contact() {
  if (await db.one(`SELECT 1 AS x FROM settings WHERE key = 'migration_update4_contact'`)) return;
  for (const key of PUBLIC_KEYS) {
    const row = await db.one('SELECT value FROM settings WHERE key = $1', [key]);
    if (!row?.value) continue;
    const fixed = deepFix(row.value);
    if (JSON.stringify(fixed) !== JSON.stringify(row.value)) {
      await db.query('UPDATE settings SET value = $2, updated_at = now() WHERE key = $1', [key, JSON.stringify(fixed)]);
    }
  }
  await db.query(`INSERT INTO settings (key, value) VALUES ('migration_update4_contact', to_jsonb(now()::text)) ON CONFLICT (key) DO NOTHING`);
}

export async function getSetting(key) {
  return structuredClone((cache || (await load()))[key] ?? DEFAULT_SETTINGS[key]);
}

export async function getAllSettings({ publicOnly = false } = {}) {
  const out = structuredClone(cache || (await load()));
  if (!publicOnly) return out;
  const pub = Object.fromEntries(PUBLIC_KEYS.map((k) => [k, out[k]]));
  // The administrator's email is internal: it never goes to the public website.
  if (pub.clinic) delete pub.clinic.adminEmail;
  return pub;
}

export async function setSetting(key, value) {
  if (!(key in DEFAULT_SETTINGS)) throw Object.assign(new Error(`Unknown setting ${key}`), { status: 400 });
  await db.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
  if (cache) cache[key] = key === 'hours' ? { ...value, slotMinutes: 10 } : value;
  return value;
}
