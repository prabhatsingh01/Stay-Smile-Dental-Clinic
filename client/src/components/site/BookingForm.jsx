import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, Loader2, Phone, Sun, Moon } from 'lucide-react';
import { api } from '../../lib/api.js';
import { addDays, fmtDate, fmtTime, clinicPhones, todayStr, weekdayOf } from '../../lib/format.js';
import { checkIndianMobile } from '../../lib/phone.js';
import { TREATMENT_NAMES } from '../../data/content.js';
import { useSettings } from '../../context/SettingsContext.jsx';

const EMPTY = { name: '', mobile: '', email: '', treatment: '', date: '', time: '', message: '', website: '' };

function validate(f) {
  const e = {};
  if (f.name.trim().length < 2) e.name = 'Please enter the patient’s name';
  const m = checkIndianMobile(f.mobile);
  if (!m.ok) e.mobile = m.error;
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) e.email = 'Enter a valid email address';
  if (!f.treatment) e.treatment = 'Please select a treatment';
  if (!f.date) e.date = 'Please choose a date';
  if (!f.time) e.time = 'Please choose a time slot';
  return e;
}

export default function BookingForm({ compact = false }) {
  const { settings } = useSettings();
  const [params] = useSearchParams();
  const [form, setForm] = useState(() => ({ ...EMPTY, treatment: params.get('treatment') || '' }));
  const [errors, setErrors] = useState({});
  const [slots, setSlots] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [done, setDone] = useState(null);

  const today = todayStr();
  const maxDate = addDays(today, settings.hours.maxDaysAhead || 60);
  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value, ...(k === 'date' ? { time: '' } : {}) }));
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  useEffect(() => {
    if (!form.date) return setSlots(null);
    let active = true;
    setLoadingSlots(true);
    api
      .get(`/public/availability?date=${form.date}`)
      .then((d) => active && setSlots(d))
      .catch(() => active && setSlots({ open: false, note: 'Could not load time slots. Please call the clinic.', slots: [] }))
      .finally(() => active && setLoadingSlots(false));
    return () => {
      active = false;
    };
  }, [form.date]);

  const grouped = useMemo(() => {
    const list = slots?.slots || [];
    return { morning: list.filter((s) => s.time < '14:00'), evening: list.filter((s) => s.time >= '14:00') };
  }, [slots]);

  const dayInfo = form.date ? settings.hours.days[weekdayOf(form.date)] : null;

  async function submit(e) {
    e.preventDefault();
    setServerError('');
    const v = validate(form);
    setErrors(v);
    if (Object.keys(v).length) return;
    setSubmitting(true);
    try {
      const res = await api.post('/public/appointments', { ...form, email: form.email || undefined });
      setDone({ ...res, name: form.name });
      setForm({ ...EMPTY });
    } catch (err) {
      setErrors(err.fields || {});
      setServerError(err.message);
      if (err.status === 409 || err.fields?.time) {
        // Slot was just taken or became invalid: refresh the list.
        api.get(`/public/availability?date=${form.date}`).then(setSlots).catch(() => {});
        setForm((f) => ({ ...f, time: '' }));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="card p-8 text-center sm:p-10" role="status">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success-light text-success">
          <CheckCircle2 className="h-9 w-9" />
        </span>
        <h3 className="mt-5 text-2xl font-extrabold">Appointment booked</h3>
        <p className="mx-auto mt-3 max-w-md text-ink-soft">
          Thank you, {done.name}. Your appointment is scheduled for <b>{fmtDate(done.date)}</b> at <b>{fmtTime(done.time)}</b>. If you need to change or cancel it, please call the clinic.
        </p>
        {done.smsStatus === 'sent' && <p className="mt-2 text-sm text-ink-muted">An acknowledgement text has been sent to your mobile number.</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" className="btn-secondary" onClick={() => setDone(null)}>
            Book another appointment
          </button>
          {clinicPhones(settings.clinic).map((p) => (
            <a key={p.href} href={p.href} className="btn-primary">
              <Phone className="h-4 w-4" /> {p.display}
            </a>
          ))}
        </div>
      </div>
    );
  }

  const field = (k) => `input ${errors[k] ? 'input-error' : ''}`;

  return (
    <form onSubmit={submit} noValidate className={`card ${compact ? 'p-6' : 'p-6 sm:p-8'}`} aria-label="Book an appointment">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="b-name">Patient Name *</label>
          <input id="b-name" className={field('name')} value={form.name} onChange={set('name')} autoComplete="name" placeholder="Full name" aria-invalid={!!errors.name} />
          {errors.name && <p className="field-error">{errors.name}</p>}
        </div>
        <div>
          <label className="label" htmlFor="b-mobile">Mobile Number *</label>
          <input id="b-mobile" className={field('mobile')} value={form.mobile} onChange={set('mobile')} inputMode="tel" autoComplete="tel" placeholder="10-digit mobile number" aria-invalid={!!errors.mobile} />
          {errors.mobile && <p className="field-error">{errors.mobile}</p>}
        </div>
        <div>
          <label className="label" htmlFor="b-email">Email Address</label>
          <input id="b-email" type="email" className={field('email')} value={form.email} onChange={set('email')} autoComplete="email" placeholder="Optional" aria-invalid={!!errors.email} />
          {errors.email && <p className="field-error">{errors.email}</p>}
        </div>
        <div>
          <label className="label" htmlFor="b-treatment">Select Treatment *</label>
          <select id="b-treatment" className={field('treatment')} value={form.treatment} onChange={set('treatment')} aria-invalid={!!errors.treatment}>
            <option value="">Choose a treatment</option>
            {TREATMENT_NAMES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {errors.treatment && <p className="field-error">{errors.treatment}</p>}
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="b-date">Preferred Appointment Date *</label>
          <input id="b-date" type="date" className={field('date')} value={form.date} min={today} max={maxDate} onChange={set('date')} aria-invalid={!!errors.date} />
          {errors.date && <p className="field-error">{errors.date}</p>}
        </div>
        <div className="sm:col-span-2">
          <span className="label">Preferred Time *</span>
          {!form.date && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-ink-muted">Choose a date to see the available times.</p>}
          {form.date && loadingSlots && (
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking available times…
            </p>
          )}
          {form.date && !loadingSlots && slots && !slots.open && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {slots.note || dayInfo?.note || 'The clinic is closed on this day.'} {' '}
              Call {clinicPhones(settings.clinic).map((p, i) => <span key={p.href}>{i > 0 && ' or '}<a className="font-semibold underline" href={p.href}>{p.display}</a></span>)}
            </p>
          )}
          {form.date && !loadingSlots && slots?.open && (
            <div className="space-y-3" role="radiogroup" aria-label="Available time slots">
              {[
                ['Morning', Sun, grouped.morning],
                ['Evening', Moon, grouped.evening],
              ].map(([label, I, list]) =>
                list.length ? (
                  <div key={label}>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      <I className="h-3.5 w-3.5" /> {label}
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {list.map((s) => (
                        <button
                          type="button"
                          key={s.time}
                          role="radio"
                          aria-checked={form.time === s.time}
                          disabled={!s.available}
                          onClick={() => {
                            setForm((f) => ({ ...f, time: s.time }));
                            setErrors((er) => ({ ...er, time: undefined }));
                          }}
                          className={`rounded-xl border px-2 py-2 text-sm font-semibold transition ${
                            form.time === s.time
                              ? 'border-brand-600 bg-brand-700 text-white shadow-glow'
                              : s.available
                                ? 'border-slate-200 bg-white text-ink hover:border-brand-400 hover:bg-brand-50'
                                : 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through'
                          }`}
                        >
                          {fmtTime(s.time)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null,
              )}
              {!slots.slots.some((s) => s.available) && <p className="text-sm text-amber-700">No times are left on this date. Please choose another day.</p>}
            </div>
          )}
          {errors.time && <p className="field-error">{errors.time}</p>}
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="b-msg">Additional Message</label>
          <textarea id="b-msg" rows={3} className="input" value={form.message} onChange={set('message')} placeholder="Tell us about your concern (optional)" maxLength={1000} />
        </div>
        {/* Honeypot field: hidden from people, catches bots */}
        <input type="text" name="website" value={form.website} onChange={set('website')} className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      </div>
      {serverError && <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700" role="alert">{serverError}</p>}
      <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-muted">Your appointment is booked when you submit. We will send reminders to this mobile number.</p>
        <button type="submit" className="btn-primary btn-lg w-full sm:w-auto" disabled={submitting}>
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <CalendarCheck className="h-5 w-5" />} Book Appointment
        </button>
      </div>
    </form>
  );
}
