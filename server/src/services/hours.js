import { db } from '../db/index.js';
import { getSetting } from './settings.js';
import { today, nowTime, addDays, weekday, toMinutes, fromMinutes } from './time.js';

/**
 * Appointments start every 10 minutes (09:00, 09:10, 09:20 ...) everywhere: admin, staff, follow-ups and the website.
 * Fixed since Update 5 (Dec 2026); the old "slot length" setting is no longer used.
 */
export const APPOINTMENT_INTERVAL_MINUTES = 10;

/** True when an HH:MM time sits exactly on the 10-minute grid. */
export const onInterval = (time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time)) && toMinutes(time) % APPOINTMENT_INTERVAL_MINUTES === 0;

/** All slot start times (HH:MM) for a date according to the configured hours, every 10 minutes on the clock grid. */
export function slotsForDate(hours, dateStr) {
  const day = hours.days?.[weekday(dateStr)];
  if (!day || !day.open) return { open: false, note: day?.note || 'Closed', slots: [] };
  if ((hours.closedDates || []).includes(dateStr)) return { open: false, note: 'The clinic is closed on this date.', slots: [] };
  const step = APPOINTMENT_INTERVAL_MINUTES;
  const slots = [];
  for (const s of day.sessions || []) {
    // A session starting off the grid (e.g. 10:05) starts its slots at the next 10-minute mark (10:10).
    const first = Math.ceil(toMinutes(s.start) / step) * step;
    for (let m = first; m + step <= toMinutes(s.end); m += step) slots.push(fromMinutes(m));
  }
  return { open: true, note: day.note || '', slots };
}

/**
 * Checks that a date/time is inside configured hours, not in the past and within the booking window.
 * Returns an error message, or null when the slot is valid.
 */
export async function validateSlot(dateStr, time, { allowPast = false, allowOffHours = false } = {}) {
  if (!onInterval(time)) return `Appointment times must be on a ${APPOINTMENT_INTERVAL_MINUTES}-minute interval (for example 09:00, 09:10 or 09:20).`;
  const hours = await getSetting('hours');
  const t = today();
  if (!allowPast) {
    if (dateStr < t) return 'Please choose a date from today onwards.';
    if (dateStr === t && toMinutes(time) <= toMinutes(nowTime())) return 'That time has already passed today. Please choose a later time.';
  }
  if (!allowOffHours) {
    const maxDays = Number(hours.maxDaysAhead) || 60;
    if (!allowPast && dateStr > addDays(t, maxDays)) return `Appointments can be booked up to ${maxDays} days in advance.`;
    const { open, note, slots } = slotsForDate(hours, dateStr);
    if (!open) return note || 'The clinic is closed on this day.';
    if (!slots.includes(time)) return 'Please choose one of the available time slots within clinic hours.';
  }
  return null;
}

/** Slots for a date with the ones already taken by the doctor marked unavailable. */
export async function availability(dateStr, doctor) {
  const hours = await getSetting('hours');
  const info = slotsForDate(hours, dateStr);
  const taken = await db.many(
    `SELECT to_char(appointment_time, 'HH24:MI') AS t FROM appointments
     WHERE appointment_date = $1 AND doctor_name = $2 AND status IN ('pending','scheduled','confirmed','follow_up')`,
    [dateStr, doctor],
  );
  const takenSet = new Set(taken.map((r) => r.t));
  const t = today();
  const now = toMinutes(nowTime());
  return {
    ...info,
    slots: info.slots.map((s) => ({
      time: s,
      available: !takenSet.has(s) && !(dateStr < t) && !(dateStr === t && toMinutes(s) <= now),
    })),
  };
}
