// Search engine metadata for every public page. Plain JavaScript (no JSX, no browser APIs) so the
// build script scripts/prerender.mjs can use the same titles, descriptions and structured data that
// the React <Seo> component renders in the browser. Edit page titles and descriptions here.
import { TREATMENTS, PHOTOS, imgJpg } from '../data/content.js';

// The public address of the website, used for canonical URLs, Open Graph and the sitemap.
// Set VITE_SITE_URL in the website's build environment (Vercel → staysmile → Settings → Environment Variables).
const ENV_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL) || (typeof process !== 'undefined' && process.env?.VITE_SITE_URL) || '';
export const SITE_URL = String(ENV_URL || 'https://staysmile.vercel.app').replace(/\/+$/, '');
export const SITE_NAME = 'Stay Smile Dental Care';
const LOCAL = 'Mayur Vihar Phase III, Delhi';

// Name, address and phone (NAP). Kept identical everywhere (Google Business Profile, website, structured data).
export const NAP = {
  name: SITE_NAME,
  doctor: 'Dr. Bandana Kumari',
  street: 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III',
  locality: 'Delhi',
  region: 'Delhi',
  postalCode: '110096',
  country: 'IN',
  phones: ['09555405839', '08076536165'],
};

export const absUrl = (path = '/') => (/^https?:/.test(path) ? path : `${SITE_URL}${path.startsWith('/') ? '' : '/'}${path}`);
const OG_IMAGE = imgJpg(PHOTOS.hero);
const clip = (s, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

const HOURS = [
  { days: ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '10:00', closes: '13:30' },
  { days: ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '17:00', closes: '21:00' },
];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Opening hours as schema.org specifications, from the clinic's saved hours when available. */
export function openingHours(hours) {
  if (!hours?.days) return HOURS.map((h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: h.days, opens: h.opens, closes: h.closes }));
  const byWindow = {};
  for (const [d, day] of Object.entries(hours.days)) {
    if (!day?.open) continue;
    for (const s of day.sessions || []) (byWindow[`${s.start}-${s.end}`] ||= []).push(DAY[Number(d)]);
  }
  return Object.entries(byWindow).map(([w, days]) => {
    const [opens, closes] = w.split('-');
    return { '@type': 'OpeningHoursSpecification', dayOfWeek: days, opens, closes };
  });
}

/** The clinic as a schema.org Dentist (a LocalBusiness and MedicalBusiness type). */
export function clinicSchema(settings) {
  const c = settings?.clinic || {};
  const phones = [c.phone, c.phone2].filter(Boolean);
  const sameAs = [c.rating?.googleUrl, ...Object.values(c.social || {})].filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));
  return {
    '@context': 'https://schema.org',
    '@type': 'Dentist',
    '@id': `${SITE_URL}/#clinic`,
    name: c.name || NAP.name,
    url: `${SITE_URL}/`,
    image: absUrl(OG_IMAGE),
    logo: absUrl('/logo.png'),
    telephone: phones.length ? phones : NAP.phones,
    ...(c.email ? { email: c.email } : {}),
    address: { '@type': 'PostalAddress', streetAddress: NAP.street, addressLocality: NAP.locality, addressRegion: NAP.region, postalCode: NAP.postalCode, addressCountry: NAP.country },
    areaServed: ['Mayur Vihar Phase III', 'Mayur Vihar', 'Kondli', 'East Delhi', 'Delhi'].map((name) => ({ '@type': 'Place', name })),
    medicalSpecialty: 'Dentistry',
    availableService: TREATMENTS.map((t) => ({ '@type': 'MedicalProcedure', name: t.name, url: `${SITE_URL}/treatments/${t.slug}` })),
    employee: { '@type': 'Person', name: c.doctor || NAP.doctor, jobTitle: 'Dentist' },
    openingHoursSpecification: openingHours(settings?.hours),
    hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.mapQuery || `${NAP.name}, ${NAP.street}, Delhi ${NAP.postalCode}`)}`,
    ...(sameAs.length ? { sameAs } : {}),
  };
}

const crumbs = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absUrl(path) })),
});

/** Metadata for a pathname. Returns null for paths that are not public pages. */
export function pageMeta(pathname, settings) {
  const path = (pathname || '/').replace(/\/+$/, '') || '/';
  const doctor = settings?.doctor?.name || NAP.doctor;
  const pages = {
    '/': {
      title: `Dentist in ${LOCAL} | ${SITE_NAME}`,
      description: `${SITE_NAME} with ${doctor} in ${LOCAL}. Root canal treatment, fillings, extractions, dentures, crowns, braces and implants. Book online or call.`,
      h1: `Dental care in ${LOCAL}`,
      schema: [clinicSchema(settings), { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${SITE_URL}/#website`, name: SITE_NAME, url: `${SITE_URL}/`, publisher: { '@id': `${SITE_URL}/#clinic` } }],
    },
    '/about': {
      title: `About Us | ${SITE_NAME}, ${LOCAL}`,
      description: `Learn about ${SITE_NAME}, a patient-focused dental clinic led by ${doctor} on Hanuman Mandir Road, GD Colony, ${LOCAL}.`,
      h1: `About ${SITE_NAME}`,
      schema: [crumbs([['Home', '/'], ['About Us', '/about']])],
    },
    '/treatments': {
      title: `Dental Treatments in ${LOCAL} | ${SITE_NAME}`,
      description: 'Root canal treatment, extractions, GIC and laser fillings, scaling, dentures, crowns, bridges, braces and dental implants in Mayur Vihar Phase III, Delhi.',
      h1: 'Dental treatments',
      schema: [crumbs([['Home', '/'], ['Treatments', '/treatments']])],
    },
    '/doctor': {
      title: `${doctor}, Dentist in ${LOCAL} | ${SITE_NAME}`,
      description: `Meet ${doctor}, dentist at ${SITE_NAME} in ${LOCAL}. Book a consultation online or call the clinic.`,
      h1: doctor,
      schema: [
        { '@context': 'https://schema.org', '@type': 'Person', name: doctor, jobTitle: 'Dentist', worksFor: { '@id': `${SITE_URL}/#clinic` }, url: absUrl('/doctor'), ...(settings?.doctor?.photo ? { image: absUrl(settings.doctor.photo) } : {}) },
        crumbs([['Home', '/'], ['Doctor', '/doctor']]),
      ],
    },
    '/gallery': {
      title: `Clinic Gallery | ${SITE_NAME}, ${LOCAL}`,
      description: `Photos of ${SITE_NAME}: clinic interior, treatment rooms and dental equipment in ${LOCAL}.`,
      h1: 'Clinic gallery',
      schema: [crumbs([['Home', '/'], ['Gallery', '/gallery']])],
    },
    '/testimonials': {
      title: `Patient Reviews | ${SITE_NAME}, ${LOCAL}`,
      description: `Verified patient reviews and the Google rating of ${SITE_NAME}, dental clinic in ${LOCAL}.`,
      h1: 'Patient testimonials',
      schema: [crumbs([['Home', '/'], ['Testimonials', '/testimonials']])],
    },
    '/contact': {
      title: `Contact & Directions | ${SITE_NAME}, ${LOCAL}`,
      description: `Call ${NAP.phones.map((p) => p.replace('+91-', '0')).join(' / ')} or visit us at A-630 Hanuman Mandir Road, GD Colony, ${LOCAL} 110096. Hours and map.`,
      h1: 'Contact us',
      schema: [crumbs([['Home', '/'], ['Contact', '/contact']])],
    },
    '/appointment': {
      title: `Book a Dental Appointment | ${SITE_NAME}`,
      description: `Book a dental appointment online at ${SITE_NAME}, ${LOCAL}. Choose your treatment, date and time.`,
      h1: 'Book an appointment',
      schema: [crumbs([['Home', '/'], ['Book an Appointment', '/appointment']])],
    },
  };
  let m = pages[path];
  const t = !m && path.startsWith('/treatments/') ? TREATMENTS.find((x) => `/treatments/${x.slug}` === path) : null;
  if (t) {
    m = {
      title: `${t.name} in ${LOCAL} | ${SITE_NAME}`,
      description: clip(`${t.short} ${t.name} at ${SITE_NAME}, ${LOCAL}. Book a consultation with ${doctor}.`),
      h1: t.name,
      image: imgJpg(t.photo || PHOTOS.treating),
      schema: [
        { '@context': 'https://schema.org', '@type': 'MedicalProcedure', name: t.name, description: t.short, url: absUrl(path), procedureType: 'https://schema.org/TherapeuticProcedure', howPerformed: (t.process || []).join('. ') || undefined },
        crumbs([['Home', '/'], ['Treatments', '/treatments'], [t.name, path]]),
      ],
    };
  }
  if (!m) return null;
  return { ...m, path, canonical: absUrl(path === '/' ? '/' : path), image: absUrl(m.image || OG_IMAGE), description: clip(m.description) };
}

/** Every public page, for the sitemap and the pre-rendered page heads. */
export const PUBLIC_PATHS = ['/', '/about', '/treatments', ...TREATMENTS.map((t) => `/treatments/${t.slug}`), '/doctor', '/gallery', '/testimonials', '/contact', '/appointment'];
