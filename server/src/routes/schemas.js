import { z } from 'zod';
import { checkIndianMobile } from '../services/phone.js';

const emptyToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

export const str = (max = 500) => z.string().trim().max(max);
export const optStr = (max = 2000) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date');
export const optDate = z.preprocess(emptyToNull, date.nullable().optional());
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a valid time');
export const money = z.coerce.number().min(0, 'Must be 0 or more').max(10_000_000);

export const mobile = z
  .string({ message: 'Enter a mobile number' })
  .transform((v, ctx) => {
    const r = checkIndianMobile(v);
    if (!r.ok) {
      ctx.addIssue({ code: 'custom', message: r.error });
      return z.NEVER;
    }
    return r.value;
  });
export const optMobile = z.preprocess(emptyToNull, mobile.nullable().optional());
export const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(200);
export const optEmail = z.preprocess(emptyToNull, email.nullable().optional());

export const PAYMENT_METHODS = ['cash', 'upi', 'debit_card', 'credit_card', 'online', 'bank_transfer', 'other'];
export const APPT_STATUSES = ['pending', 'scheduled', 'confirmed', 'visited', 'not_visited', 'cancelled', 'rescheduled', 'follow_up', 'overdue'];
export const ACTIVE_APPT = ['pending', 'scheduled', 'confirmed', 'follow_up'];

export const pageQuery = (q) => {
  const page = Math.max(1, Number(q.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(q.limit) || 25));
  return { page, limit, offset: (page - 1) * limit };
};
