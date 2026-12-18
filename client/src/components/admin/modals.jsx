import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarX2, Clock3, Repeat, UserCheck, UserPlus, UserX, XCircle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { announceChange } from '../../lib/hooks.js';
import { METHODS, addDays, fmtDate, fmtTime, inr, todayStr } from '../../lib/format.js';
import { TREATMENT_NAMES } from '../../data/content.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { Badge, Field, Input, Modal, PatientPicker, Select, StatusBadge, Textarea, TrackingBadge, useToast } from './ui.jsx';

/** Time slots for a date, with taken ones disabled. */
export function SlotPicker({ date, doctor, value, onChange, error, excludeTime }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!date) return setData(null);
    let on = true;
    api.get(`/appointments/availability?date=${date}${doctor ? `&doctor=${encodeURIComponent(doctor)}` : ''}`).then((d) => on && setData(d)).catch(() => on && setData(null));
    return () => {
      on = false;
    };
  }, [date, doctor]);
  return (
    <Field label="Appointment Time" error={error} required>
      {!date && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">Choose a date first.</p>}
      {date && data && !data.open && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{data.note || 'Clinic closed on this day.'}</p>}
      {date && data?.open && (
        <div className="grid max-h-52 grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6">
          {data.slots.map((s) => {
            const ok = s.available || s.time === excludeTime;
            return (
              <button key={s.time} type="button" disabled={!ok} onClick={() => onChange(s.time)} className={`rounded-lg border px-1.5 py-1.5 text-xs font-semibold transition ${value === s.time ? 'border-brand-600 bg-brand-700 text-white' : ok ? 'border-slate-200 hover:border-brand-400 hover:bg-brand-50' : 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through'}`}>
                {fmtTime(s.time)}
              </button>
            );
          })}
        </div>
      )}
    </Field>
  );
}

export function NewAppointmentModal({ open, onClose, onSaved, patient: initialPatient, date: initialDate, followUp = false }) {
  const { settings } = useSettings();
  const toast = useToast();
  const blank = () => ({ patient: initialPatient || null, walkIn: false, patient_name: '', mobile: '', appointment_date: initialDate || '', appointment_time: '', doctor_name: settings.doctors[0], treatment: '', notes: '', status: followUp ? 'follow_up' : 'scheduled', send_sms: true });
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setF(blank());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const recordOnly = ['visited', 'not_visited'].includes(f.status);

  async function save() {
    setSaving(true);
    setErrors({});
    try {
      const body = {
        appointment_date: f.appointment_date,
        appointment_time: f.appointment_time,
        doctor_name: f.doctor_name,
        treatment: f.treatment,
        notes: f.notes,
        status: f.status,
        send_sms: f.send_sms,
        ...(f.walkIn ? { patient_name: f.patient_name, mobile: f.mobile } : { patient_id: f.patient?.id }),
      };
      const a = await api.post('/appointments', body);
      toast(`Appointment booked for ${fmtDate(a.appointment_date)} at ${fmtTime(a.appointment_time)}`);
      announceChange();
      onSaved?.(a);
      onClose();
    } catch (e) {
      setErrors({ ...e.fields, _: e.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={followUp ? 'Schedule follow-up' : 'Book appointment'} size="lg" footer={<><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn-primary" disabled={saving} onClick={save}><CalendarCheck className="h-4 w-4" /> Save appointment</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {!f.walkIn ? (
            <PatientPicker value={f.patient} onChange={(p) => set('patient', p)} error={errors.patient_id} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Patient Name" required value={f.patient_name} onChange={(e) => set('patient_name', e.target.value)} error={errors.patient_name} />
              <Input label="Mobile Number" required value={f.mobile} onChange={(e) => set('mobile', e.target.value)} error={errors.mobile} inputMode="tel" />
            </div>
          )}
          <button type="button" className="mt-1.5 text-xs font-semibold text-brand-700" onClick={() => set('walkIn', !f.walkIn)}>
            {f.walkIn ? 'Choose a registered patient instead' : 'Not registered yet? Enter name and mobile'}
          </button>
        </div>
        <Input label="Appointment Date" type="date" required value={f.appointment_date} min={recordOnly ? undefined : todayStr()} onChange={(e) => setF((x) => ({ ...x, appointment_date: e.target.value, appointment_time: '' }))} error={errors.appointment_date} />
        <Select label="Dentist / Doctor" value={f.doctor_name} onChange={(e) => setF((x) => ({ ...x, doctor_name: e.target.value, appointment_time: '' }))}>
          {settings.doctors.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </Select>
        <div className="sm:col-span-2">
          <SlotPicker date={f.appointment_date} doctor={f.doctor_name} value={f.appointment_time} onChange={(t) => set('appointment_time', t)} error={errors.appointment_time} />
        </div>
        <Field label="Treatment Type">
          <input className="input" list="treatment-list" value={f.treatment} onChange={(e) => set('treatment', e.target.value)} placeholder="Choose or type a treatment" />
          <datalist id="treatment-list">
            {TREATMENT_NAMES.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Select label="Appointment Status" value={f.status} onChange={(e) => set('status', e.target.value)}>
          <option value="scheduled">Scheduled</option>
          <option value="follow_up">Follow-up Required</option>
          <option value="visited">Visited (record a past visit)</option>
          <option value="not_visited">Not Visited (record a past visit)</option>
        </Select>
        <Textarea label="Appointment Notes" className="sm:col-span-2" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.send_sms} onChange={(e) => set('send_sms', e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600" /> Send an appointment text to the patient
        </label>
        {errors._ && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2">{errors._}</p>}
      </div>
    </Modal>
  );
}

/** Visited / not visited / cancel / reschedule / link patient: everything staff do with one appointment. */
export function AppointmentActionsModal({ appointment: a, onClose, onChanged }) {
  const toast = useToast();
  const [mode, setMode] = useState('menu');
  const [note, setNote] = useState('');
  const [next, setNext] = useState({ date: '', time: '' });
  const [rs, setRs] = useState({ date: '', time: '' });
  const [linkTo, setLinkTo] = useState(null);
  const [sendSms, setSendSms] = useState(true);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode('menu');
    setNote('');
    setNext({ date: '', time: '' });
    setRs({ date: '', time: '' });
    setLinkTo(null);
    setErrors({});
  }, [a?.id]);

  if (!a) return null;
  const closed = ['cancelled', 'rescheduled'].includes(a.status);
  const future = a.appointment_date > todayStr();

  async function run(fn, msg) {
    setBusy(true);
    setErrors({});
    try {
      await fn();
      toast(msg);
      announceChange();
      onChanged?.();
      onClose();
    } catch (e) {
      setErrors({ ...e.fields, _: e.message });
    } finally {
      setBusy(false);
    }
  }
  const setStatus = (status, extra = {}) => run(() => api.patch(`/appointments/${a.id}/status`, { status, note, send_sms: sendSms, ...extra }), `Marked as ${status.replace('_', ' ')}`);

  const actions = [
    !closed && !future && a.status !== 'visited' && { key: 'visited', label: 'Mark Visited', icon: UserCheck, tone: 'text-emerald-700', run: () => setMode('visited') },
    !closed && !future && !['visited', 'not_visited'].includes(a.status) && { key: 'not_visited', label: 'Mark Not Visited', icon: UserX, tone: 'text-rose-700', run: () => setStatus('not_visited') },
    !closed && a.status !== 'visited' && { key: 'reschedule', label: 'Reschedule', icon: Repeat, tone: 'text-violet-700', run: () => setMode('reschedule') },
    !closed && a.status !== 'follow_up' && a.status !== 'visited' && { key: 'follow', label: 'Mark Follow-up Required', icon: Clock3, tone: 'text-orange-700', run: () => setStatus('follow_up') },
    !closed && a.status !== 'visited' && { key: 'cancel', label: 'Cancel Appointment', icon: XCircle, tone: 'text-slate-700', run: () => setMode('cancel') },
    !a.patient_id && { key: 'link', label: 'Link to Patient', icon: UserPlus, tone: 'text-sky-700', run: () => setMode('link') },
  ].filter(Boolean);

  return (
    <Modal open={!!a} onClose={onClose} title="Appointment" size="md">
      <div className="rounded-2xl bg-slate-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-display text-lg font-bold">{a.patient_name}</p>
            <p className="text-sm text-slate-500">
              {a.patient_code ? <Link className="font-mono text-brand-700" to={`/admin/patients/${a.patient_id}`}>{a.patient_code}</Link> : <Badge tone="amber">Not registered</Badge>} · {a.mobile}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <StatusBadge status={a.status} />
            {a.tracking && <TrackingBadge tracking={a.tracking} />}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div><dt className="text-xs text-slate-500">Date & time</dt><dd className="font-semibold">{fmtDate(a.appointment_date)} · {fmtTime(a.appointment_time)}</dd></div>
          <div><dt className="text-xs text-slate-500">Dentist</dt><dd className="font-semibold">{a.doctor_name}</dd></div>
          <div><dt className="text-xs text-slate-500">Treatment</dt><dd className="font-semibold">{a.treatment || '—'}</dd></div>
          <div><dt className="text-xs text-slate-500">Source</dt><dd className="font-semibold capitalize">{a.source}{a.is_follow_up ? ' · follow-up' : ''}</dd></div>
        </dl>
        {a.message && <p className="mt-3 rounded-xl bg-white p-3 text-sm text-slate-600"><b>Patient message:</b> {a.message}</p>}
        {a.notes && <p className="mt-2 whitespace-pre-line rounded-xl bg-white p-3 text-sm text-slate-600"><b>Notes:</b> {a.notes}</p>}
      </div>

      {mode === 'menu' && (
        <>
          {actions.length > 0 ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {actions.map((x) => (
                <button key={x.key} type="button" disabled={busy} onClick={x.run} className={`flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold transition hover:border-brand-300 hover:bg-brand-50/50 ${x.tone}`}>
                  <x.icon className="h-4 w-4" /> {x.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">This appointment is closed.</p>
          )}
          {actions.length > 0 && (
            <>
              <Textarea label="Note (optional, saved with the status change)" className="mt-4" value={note} onChange={(e) => setNote(e.target.value)} />
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} className="h-4 w-4 rounded border-slate-300" /> Text the patient when rescheduling or cancelling
              </label>
            </>
          )}
          {!a.patient_id && (
            <Link to={`/admin/patients/new?from_appointment=${a.id}&name=${encodeURIComponent(a.patient_name)}&mobile=${a.mobile}${a.email ? `&email=${encodeURIComponent(a.email)}` : ''}`} className="btn-secondary mt-4 w-full">
              <UserPlus className="h-4 w-4" /> Register as new patient
            </Link>
          )}
        </>
      )}

      {mode === 'visited' && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-slate-600">Mark the visit as completed. You can also set the recommended next visit, which creates a follow-up appointment automatically.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Recommended next visit date" type="date" min={addDays(todayStr(), 1)} value={next.date} onChange={(e) => setNext({ date: e.target.value, time: '' })} error={errors.next_visit_date} disabled={!a.patient_id} hint={!a.patient_id ? 'Register or link the patient first' : 'Optional'} />
          </div>
          {next.date && <SlotPicker date={next.date} doctor={a.doctor_name} value={next.time} onChange={(t) => setNext((n) => ({ ...n, time: t }))} error={errors.next_visit_time} />}
          <Textarea label="Visit note" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setMode('menu')}>Back</button>
            <button type="button" className="btn-primary" disabled={busy} onClick={() => setStatus('visited', next.date ? { next_visit_date: next.date, next_visit_time: next.time || undefined } : {})}>
              <UserCheck className="h-4 w-4" /> Mark visited
            </button>
          </div>
        </div>
      )}

      {mode === 'reschedule' && (
        <div className="mt-4 space-y-4">
          <Input label="New date" type="date" min={todayStr()} value={rs.date} onChange={(e) => setRs({ date: e.target.value, time: '' })} error={errors.appointment_date} />
          <SlotPicker date={rs.date} doctor={a.doctor_name} value={rs.time} onChange={(t) => setRs((x) => ({ ...x, time: t }))} error={errors.appointment_time} />
          <Textarea label="Reason (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setMode('menu')}>Back</button>
            <button type="button" className="btn-primary" disabled={busy || !rs.date || !rs.time} onClick={() => run(() => api.post(`/appointments/${a.id}/reschedule`, { appointment_date: rs.date, appointment_time: rs.time, note, send_sms: sendSms }), `Rescheduled to ${fmtDate(rs.date)} at ${fmtTime(rs.time)}`)}>
              <Repeat className="h-4 w-4" /> Reschedule
            </button>
          </div>
        </div>
      )}

      {mode === 'cancel' && (
        <div className="mt-4 space-y-4">
          <Textarea label="Reason for cancelling" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setMode('menu')}>Back</button>
            <button type="button" className="btn-danger" disabled={busy} onClick={() => setStatus('cancelled')}>
              <CalendarX2 className="h-4 w-4" /> Cancel appointment
            </button>
          </div>
        </div>
      )}

      {mode === 'link' && (
        <div className="mt-4 space-y-4">
          <PatientPicker value={linkTo} onChange={setLinkTo} label="Existing patient" />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setMode('menu')}>Back</button>
            <button type="button" className="btn-primary" disabled={busy || !linkTo} onClick={() => run(() => api.post(`/appointments/${a.id}/link-patient`, { patient_id: linkTo.id }), 'Appointment linked to patient')}>
              Link patient
            </button>
          </div>
        </div>
      )}
      {errors._ && <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{errors._}</p>}
    </Modal>
  );
}

/** Receive a payment against an invoice, or as an advance when no invoice is chosen. */
export function PaymentModal({ open, onClose, onSaved, patient: initialPatient, invoice: initialInvoice }) {
  const toast = useToast();
  const [patient, setPatient] = useState(initialPatient || null);
  const [invoices, setInvoices] = useState([]);
  const [f, setF] = useState({ invoice_id: '', amount: '', method: 'cash', reference: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  // Sent with the payment so a double submit records it only once.
  const [clientRef, setClientRef] = useState('');

  useEffect(() => {
    if (!open) return;
    setClientRef(globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setPatient(initialPatient || null);
    setF({ invoice_id: initialInvoice?.id ? String(initialInvoice.id) : '', amount: initialInvoice ? String(initialInvoice.balance ?? '') : '', method: 'cash', reference: '', notes: '' });
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPatient?.id, initialInvoice?.id]);

  useEffect(() => {
    if (!patient) return setInvoices([]);
    api.get(`/invoices?patient_id=${patient.id}&outstanding=1&limit=50`).then((d) => setInvoices(d.rows)).catch(() => setInvoices([]));
  }, [patient]);

  const inv = invoices.find((i) => String(i.id) === String(f.invoice_id));

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      const p = await api.post('/payments', { patient_id: patient?.id, invoice_id: f.invoice_id ? Number(f.invoice_id) : null, amount: f.amount, method: f.method, reference: f.reference, notes: f.notes, client_ref: clientRef });
      toast(`Payment of ${inr(p.amount, 2)} recorded · ${p.receipt_number}`);
      announceChange();
      onSaved?.(p);
      onClose();
    } catch (e) {
      setErrors({ ...e.fields, _: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Receive payment" footer={<><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={save}>Record payment</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <PatientPicker value={patient} onChange={(p) => { setPatient(p); setF((x) => ({ ...x, invoice_id: '' })); }} error={errors.patient_id} disabled={!!initialInvoice} />
        </div>
        <Select label="Invoice" className="sm:col-span-2" value={f.invoice_id} onChange={(e) => { const i = invoices.find((x) => String(x.id) === e.target.value); setF((x) => ({ ...x, invoice_id: e.target.value, amount: i ? String(i.balance) : x.amount })); }} disabled={!patient || !!initialInvoice} hint={!f.invoice_id ? 'No invoice selected: the amount is recorded as an advance payment.' : undefined}>
          <option value="">Advance payment (no invoice)</option>
          {invoices.map((i) => (
            <option key={i.id} value={i.id}>
              {i.invoice_number} · balance {inr(i.balance, 2)}
            </option>
          ))}
          {initialInvoice && !invoices.some((i) => i.id === initialInvoice.id) && <option value={initialInvoice.id}>{initialInvoice.invoice_number}</option>}
        </Select>
        <Input label="Amount Received (₹)" required type="number" min="0" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} error={errors.amount} hint={inv ? `Remaining balance ${inr(inv.balance, 2)}` : undefined} />
        <Select label="Payment Method" required value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} error={errors.method}>
          {Object.entries(METHODS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
        <Input label="Reference / UTR (optional)" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        <Input label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        {errors._ && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2">{errors._}</p>}
      </div>
    </Modal>
  );
}
