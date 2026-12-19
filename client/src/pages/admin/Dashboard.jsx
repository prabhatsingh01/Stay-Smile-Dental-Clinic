import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity, BellRing, CalendarCheck, CalendarClock, CalendarPlus, ClipboardCheck, CreditCard, FilePlus2, Hourglass, Receipt, Repeat, Search, Stethoscope, UserCheck, UserPlus, Users, Wallet,
} from 'lucide-react';
import { useApi } from '../../lib/hooks.js';
import { METHODS, METHOD_COLORS, fmtDate, fmtDateTime, fmtTime, inr } from '../../lib/format.js';
import { Card, Empty, ErrorBox, Loading, StatCard, StatusBadge, TrackingBadge } from '../../components/admin/ui.jsx';
import { AppointmentActionsModal, NewAppointmentModal, PaymentModal } from '../../components/admin/modals.jsx';

const OPEN = ['pending', 'scheduled', 'confirmed', 'follow_up'];
const ACTIVITY_ICON = { registration: UserPlus, visit: UserCheck, appointment: CalendarPlus, treatment: Stethoscope, invoice: Receipt, payment: CreditCard };

function ApptRow({ a, onOpen }) {
  return (
    <button type="button" onClick={() => onOpen(a)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-brand-50/60">
      <span className="w-16 shrink-0 text-center">
        <span className="block text-sm font-bold text-ink">{fmtTime(a.appointment_time)}</span>
        <span className="block text-[10px] text-slate-400">{fmtDate(a.appointment_date, { year: undefined })}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{a.patient_name}</span>
        <span className="block truncate text-xs text-slate-500">{a.patient_code || 'Not registered'} · {a.treatment || 'Consultation'}</span>
      </span>
      <StatusBadge status={a.status} />
    </button>
  );
}

const ViewAll = ({ to }) => <Link to={to} className="text-xs font-semibold text-brand-700 hover:underline">View all</Link>;

/**
 * Clinic operations at a glance. Revenue, monthly totals and payment-method analytics are not shown here:
 * they are in the admin-only Payments & Analytics section (and the API refuses them to staff).
 */
export default function Dashboard() {
  const { data, error, loading, reload } = useApi('/dashboard', { interval: 30000 });
  const navigate = useNavigate();
  const [active, setActive] = useState(null);
  const [newAppt, setNewAppt] = useState(false);
  const [payment, setPayment] = useState(false);

  if (loading && !data) return <Loading label="Loading dashboard…" />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;
  const { stats: s, finance: f, lists: l } = data;
  const dueToday = l.today.filter((a) => OPEN.includes(a.status));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-800">Dashboard</h1>
          <p className="text-sm text-slate-500">{new Date(`${data.today}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} · updates automatically</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/patients/new" className="btn-secondary btn-sm"><UserPlus className="h-4 w-4" /> Add New Patient</Link>
          <button type="button" onClick={() => setNewAppt(true)} className="btn-secondary btn-sm"><CalendarPlus className="h-4 w-4" /> Book Appointment</button>
          <Link to="/admin/billing/new" className="btn-secondary btn-sm"><FilePlus2 className="h-4 w-4" /> Create Invoice</Link>
          <button type="button" onClick={() => setPayment(true)} className="btn-secondary btn-sm"><CreditCard className="h-4 w-4" /> Receive Payment</button>
          <Link to="/admin/patients" className="btn-primary btn-sm"><Search className="h-4 w-4" /> View Patient Records</Link>
        </div>
      </div>

      {dueToday.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-warn/30 bg-warn-light">
          <header className="flex items-center gap-2 border-b border-warn/20 px-5 py-3">
            <BellRing className="h-5 w-5 text-warn" />
            <h2 className="font-bold text-ink">Appointments due today ({dueToday.length})</h2>
          </header>
          <div className="divide-y divide-warn/15">
            {dueToday.map((a) => (
              <div key={a.id} className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <span className="rounded-lg bg-white px-3 py-2 text-center text-sm font-bold text-ink shadow-sm">{fmtTime(a.appointment_time)}</span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      {a.patient_name} {a.patient_code && <span className="font-mono text-xs text-brand-700">· {a.patient_code}</span>}
                    </p>
                    <p className="truncate text-xs text-slate-600">{a.treatment || 'Consultation'} · {a.mobile} {a.is_follow_up && '· Follow-up'}</p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-sm bg-success text-white hover:opacity-90" onClick={() => setActive(a)}>Visited</button>
                  <button type="button" className="btn btn-sm border border-danger/30 bg-white text-danger hover:bg-danger-light" onClick={() => setActive(a)}>Not Visited</button>
                  <button type="button" className="btn btn-sm border border-line bg-white text-brand-700 hover:bg-brand-50" onClick={() => setActive(a)}>Reschedule</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total Patients" value={s.total_patients} sub={`${s.new_patients_today} today · ${s.new_patients_month} this month`} icon={Users} onClick={() => navigate('/admin/patients')} />
        <StatCard label="Today's Appointments" value={s.today_appointments} icon={CalendarCheck} tone="sky" onClick={() => navigate('/admin/appointments?view=today')} />
        <StatCard label="Upcoming Appointments" value={s.upcoming_appointments} icon={CalendarClock} tone="purple" onClick={() => navigate('/admin/appointments?view=upcoming')} />
        <StatCard label="Today's Patient Visits" value={s.today_visits} sub="Marked visited today" icon={ClipboardCheck} tone="green" onClick={() => navigate('/admin/appointments?view=today')} />
        <StatCard label="Patients Requiring Follow-up" value={s.follow_up_patients} sub="Missed or due within 7 days" icon={Repeat} tone="amber" onClick={() => navigate('/admin/follow-ups')} />
        <StatCard label="Pending Appointments" value={s.pending_appointments} sub="Visit outcome not marked yet" icon={Hourglass} tone="red" onClick={() => navigate('/admin/appointments?view=pending')} />
        <StatCard label="Today's Collection" value={inr(f.today_collection)} sub={`${f.payments_today} payment${f.payments_today === 1 ? '' : 's'} today`} icon={Wallet} tone="teal" onClick={() => navigate('/admin/payments')} />
        <StatCard label="Outstanding Patient Balance" value={inr(f.outstanding_balance)} sub={`${f.patients_with_balance} patient${f.patients_with_balance === 1 ? '' : 's'} with a balance`} icon={Receipt} tone="red" onClick={() => navigate('/admin/outstanding')} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
        <Card title="Today's appointments" actions={<ViewAll to="/admin/appointments?view=today" />} bodyClass="p-2">
          {l.today.length ? l.today.map((a) => <ApptRow key={a.id} a={a} onOpen={setActive} />) : <Empty icon={CalendarCheck} title="No appointments today" />}
        </Card>
        <Card title="Upcoming appointments" actions={<ViewAll to="/admin/appointments?view=upcoming" />} bodyClass="p-2">
          {l.upcoming.length ? l.upcoming.map((a) => <ApptRow key={a.id} a={a} onOpen={setActive} />) : <Empty icon={CalendarClock} title="No upcoming appointments" />}
        </Card>
        <Card title="Pending appointments" actions={<ViewAll to="/admin/appointments?view=pending" />} bodyClass="p-2">
          {l.pending.length ? l.pending.map((a) => <ApptRow key={a.id} a={a} onOpen={setActive} />) : <Empty icon={Hourglass} title="Nothing pending" text="Every past appointment has an outcome." />}
        </Card>
        <Card title="Patients requiring follow-up" actions={<ViewAll to="/admin/follow-ups" />} bodyClass="p-2">
          {l.followUps.length ? (
            l.followUps.map((a) => (
              <button key={a.id} type="button" onClick={() => setActive(a)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-brand-50/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{a.patient_name} <span className="font-mono text-xs text-brand-700">{a.patient_code}</span></span>
                  <span className="block truncate text-xs text-slate-500">{fmtDate(a.appointment_date)} · {fmtTime(a.appointment_time)}</span>
                </span>
                <TrackingBadge tracking={a.tracking} />
              </button>
            ))
          ) : (
            <Empty icon={Repeat} title="No follow-ups due" />
          )}
        </Card>
        <Card title="Recently registered patients" actions={<ViewAll to="/admin/patients" />} bodyClass="p-2">
          {l.recentPatients.length ? (
            l.recentPatients.map((p) => (
              <Link key={p.id} to={`/admin/patients/${p.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-brand-50/60">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">{p.full_name[0]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.full_name}</span>
                  <span className="block text-xs text-slate-500">{p.patient_code} · {p.mobile}{p.age != null && ` · ${p.age} yrs`}</span>
                </span>
                <span className="text-xs text-slate-400">{fmtDate(p.registration_date)}</span>
              </Link>
            ))
          ) : (
            <Empty icon={Users} title="No patients yet" />
          )}
        </Card>
        <Card title="Today's patient activity" bodyClass="p-2">
          {l.activity.length ? (
            <ul className="max-h-96 overflow-y-auto">
              {l.activity.map((x, i) => {
                const I = ACTIVITY_ICON[x.type] || Activity;
                const body = (
                  <>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><I className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{x.full_name || 'Visitor'} {x.patient_code && <span className="font-mono text-xs text-brand-700">{x.patient_code}</span>}</span>
                      <span className="block truncate text-xs text-slate-500">{x.detail}</span>
                    </span>
                    <span className="text-[11px] text-slate-400">{new Date(x.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</span>
                  </>
                );
                return (
                  <li key={i}>
                    {x.patient_id ? (
                      <Link to={`/admin/patients/${x.patient_id}?tab=timeline`} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-brand-50/60">{body}</Link>
                    ) : (
                      <div className="flex items-center gap-3 px-2 py-2">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty icon={Activity} title="No activity yet today" />
          )}
        </Card>
      </div>

      <Card title="Recent transactions" actions={<ViewAll to="/admin/payments" />} bodyClass="p-2">
        {l.recentTransactions.length ? (
          <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2 [&>*]:min-w-0">
            {l.recentTransactions.map((t) => (
              <Link key={t.id} to={`/admin/patients/${t.patient_id}?tab=payments`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-brand-50/60">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: METHOD_COLORS[t.method] }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{t.patient_name}</span>
                  <span className="block truncate text-xs text-slate-500">{t.receipt_number} · {METHODS[t.method]} · {fmtDateTime(t.paid_at)}</span>
                </span>
                <span className={`text-sm font-bold ${t.status === 'success' ? 'text-success' : 'text-slate-400 line-through'}`}>{inr(t.amount)}</span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty icon={CreditCard} title="No transactions in the last 7 days" />
        )}
      </Card>

      <AppointmentActionsModal appointment={active} onClose={() => setActive(null)} onChanged={() => reload(true)} />
      <NewAppointmentModal open={newAppt} onClose={() => setNewAppt(false)} onSaved={() => reload(true)} />
      <PaymentModal open={payment} onClose={() => setPayment(false)} onSaved={() => reload(true)} />
    </div>
  );
}
