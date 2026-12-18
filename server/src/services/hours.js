import { db } from '../db/index.js';
import { getSetting } from './settings.js';
import { today, nowTime, addDays, weekday, toMinutes, fromMinutes } from './time.js';

/** All slot start times (HH:MM) for a date according to the configured hours. */
export function slotsForDate(hours, dateStr) {
  const day = hours.days?.[weekday(dateStr)];
  if (!day || !day.open) return { open: false, note: day?.note || 'Closed', slots: [] };
  if ((hours.closedDates || []).includes(dateStr)) return { open: false, note: 'The clinic is closed on this date.', slots: [] };
  const step = Number(hours.slotMinutes) || 30;
  const slots = [];
  for (const s of day.sessions || []) {
    for (let m = toMinutes(s.start); m + step <= toMinutes(s.end); m += step) slots.push(fromMinutes(m));
  }
  return { open: true, note: day.note || '', slots };
}

/**
 * Checks that a date/time is inside configured hours, not in the past and within the booking window.
 * Returns an error message, or null when the slot is valid.
 */
export async function validateSlot(dateStr, time, { allowPast = false, allowOffHours = false } = {}) {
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
