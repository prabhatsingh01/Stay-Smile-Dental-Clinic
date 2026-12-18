import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Fallback values match the server defaults so the site renders instantly, then refreshes from the API.
const FALLBACK = {
  clinic: {
    name: 'Stay Smile Dental Care',
    doctor: 'Dr. Bandana Kumari',
    address: 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III, Gharoli, Delhi – 110096, India',
    phone: '+918076536165',
    phoneDisplay: '080765 36165',
    phone2: '+919555405839',
    phone2Display: '95554 05839',
    email: '',
    whatsapp: '',
    mapQuery: 'Stay Smile Dental Care, A-630, Hanuman Mandir Road, GD Colony, Mayur Vihar Phase III, Delhi 110096',
    rating: { value: 4.7, count: 95, verified: false, googleUrl: '' },
    social: {},
  },
  hours: {
    slotMinutes: 30,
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

const Ctx = createContext({ settings: FALLBACK, reload: () => {} });

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(FALLBACK);
  const reload = useCallback(() => {
    api.get('/public/settings').then((s) => setSettings({ ...FALLBACK, ...s })).catch(() => {});
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return <Ctx.Provider value={{ settings, reload }}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
