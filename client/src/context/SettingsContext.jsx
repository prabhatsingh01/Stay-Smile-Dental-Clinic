import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Fallback values match the server defaults so the site renders instantly, then refreshes from the API.
const FALLBACK = {
  clinic: {
    name: 'Stay Smile Dental Care',
    doctor: 'Dr. Bandana Kumari',
    address: 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III, Delhi – 110096, India',
    // Primary number first. Kept as text so the leading zero of 09555405839 is never lost.
    phone: '09555405839',
    phoneDisplay: '09555405839',
    phone2: '+918076536165',
    phone2Display: '080765 36165',
    email: '',
    whatsapp: '',
    mapQuery: 'Stay Smile Dental Care, A-630, Hanuman Mandir Road, GD Colony, Mayur Vihar Phase III, Delhi 110096',
    social: {},
  },
  hours: {
    slotMinutes: 10,
    days: Object.fromEntries(
      [0, 1, 2, 3, 4, 5, 6].map((d) => [
        d,
        d === 1
          ? { open: false, note: 'Please call to confirm availability.', sessions: [] }
          : { open: true, note: '', sessions: [{ start: '10:00', end: '13:30' }, { start: '17:00', end: '21:00' }] },
      ]),
    ),
    closedDates: [],
    maxDaysAhead: 60,
  },
  doctor: { name: 'Dr. Bandana Kumari', photo: '', qualifications: '', specialization: '', experience: '', bio: '', philosophy: '', consultation: '' },
  doctors: ['Dr. Bandana Kumari'],
  seo: {},
};

const Ctx = createContext({ settings: FALLBACK, reload: () => {}, rating: null });
const RATING_CACHE = 'ssdc-rating';

/**
 * Google rating and review count from the server (/api/public/rating), which fetches them from the official Google
 * Places API and caches them. Nothing is hard-coded here; until the first answer arrives the last one seen in this
 * browser session is used, so the badge does not jump.
 */
function useLiveRating() {
  const [rating, setRating] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(RATING_CACHE)) || null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    api
      .get('/public/rating')
      .then((r) => {
        const v = r?.value ? r : null;
        setRating(v);
        try {
          sessionStorage.setItem(RATING_CACHE, JSON.stringify(v));
        } catch {
          /* private mode */
        }
      })
      .catch(() => {});
  }, []);
  return rating;
}

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(FALLBACK);
  const reload = useCallback(() => {
    api.get('/public/settings').then((s) => setSettings({ ...FALLBACK, ...s })).catch(() => {});
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  const rating = useLiveRating();
  return <Ctx.Provider value={{ settings, reload, rating }}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
