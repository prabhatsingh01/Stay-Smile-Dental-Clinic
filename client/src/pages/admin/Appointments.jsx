import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, FileSpreadsheet, Repeat } from 'lucide-react';
import { api, fileUrl, qs } from '../../lib/api.js';
import { useApi, useDebounced } from '../../lib/hooks.js';
import { DAY_NAMES, addDays, fmtDate, fmtTime, todayStr, weekdayOf } from '../../lib/format.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { APPOINTMENT_INTERVAL_MINUTES } from '../../lib/format.js';
import { Badge, Empty, ErrorBox, Loading, PageHeader, Pagination, SearchBox, StatusBadge, Tabs, TrackingBadge } from '../../components/admin/ui.jsx';
import { AppointmentActionsModal, NewAppointmentModal } from '../../components/admin/modals.jsx';

const VIEWS = [
  { key: 'all', label: 'All' },
  { key: 'today', label: "Today's" },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'missed', label: 'Missed' },
  { key: 'followups', label: 'Follow-ups' },
  { key: 'pending', label: 'Awaiting Outcome' },
  { key: 'online', label: 'Online Bookings' },
];
const TITLES = { all: 'All Appointments', today: "Today's Appointments", upcoming: 'Upcoming Appointments', missed: 'Missed Appointments', followups: 'Follow-ups', pending: 'Awaiting Visit Outcome', online: 'Online Bookings' };

export default function Appointments({ forcedView }) {
  const [params, setParams] = useSearchParams();
  const view = forcedView || params.get('view') || 'all';
  const { settings } = useSettings();
  const { isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ status: '', from: '', to: '', doctor: '' });
  const [page, setPage] = useState(1);
  const [active, setActive] = useState(null);
  const [newOpen, setNewOpen] = useState(params.get('new') === '1');
  const ds = useDebounced(search);
  const { data, error, loading, reload } = useApi(`/appointments${qs({ view, search: ds, ...f, page, limit: 25, order: view === 'all' ? 'desc' : undefined })}`, { interval: 60000 });
  useEffect(() => setPage(1), [ds, f, view]);

  // Open an appointment linked from a notification.
  const focus = params.get('focus');
  useEffect(() => {
    if (focus) api.get(`/appointments/${focus}`).then(setActive).catch(() => {});
  }, [focus]);

  const exportType = view === 'missed' ? 'missed' : view === 'followups' ? 'followups' : 'appointments';
  return (
    <div>
      <PageHeader
        title={TITLES[view]}
        subtitle={view === 'followups' ? 'Upcoming → Due Today → Overdue if not visited → Completed when visited' : view === 'pending' ? 'Appointments whose time has come: mark each one Visited, Not Visited, Rescheduled or Cancelled' : view === 'online' ? 'Booked by patients on the website. They are scheduled straight away; no confirmation step.' : 'Click an appointment to mark it visited or not visited, reschedule or cancel'}
        actions={
          <>
            <Link to="/admin/calendar" className="btn-secondary btn-sm"><CalendarDays className="h-4 w-4" /> Calendar</Link>
            {/* Export is admin-only (the API refuses staff too). */}
            {isAdmin && <a className="btn-secondary btn-sm" href={fileUrl(`/reports/${exportType}${qs({ format: 'xlsx', from: f.from || addDays(todayStr(), -365), to: f.to || addDays(todayStr(), 365) })}`)}><FileSpreadsheet className="h-4 w-4" /> Export</a>}
            <button type="button" className="btn-primary btn-sm" onClick={() => setNewOpen(true)}><CalendarPlus className="h-4 w-4" /> Book appointment</button>
          </>
        }
      />
      {!forcedView && <Tabs tabs={VIEWS} value={view} onChange={(k) => setParams({ view: k })} />}
      <div className="admin-card mt-4">
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 p-4 md:grid-cols-6">
          <SearchBox value={search} onChange={setSearch} placeholder="Patient, Patient ID, mobile or treatment" className="col-span-2" />
          <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status">
            <option value="">All statuses</option>
            {['scheduled', 'visited', 'not_visited', 'cancelled', 'rescheduled', 'follow_up', 'overdue'].map((s) => (
              <option key={s} value={s}>{s.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</option>
            ))}
          </select>
          <select className="input" value={f.doctor} onChange={(e) => setF({ ...f, doctor: e.target.value })} aria-label="Dentist">
            <option value="">All dentists</option>
            {settings.doctors.map((d) => <option key={d}>{d}</option>)}
          </select>
          <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From date" />
          <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To date" />
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? (
          <Loading />
        ) : !data?.rows.length ? (
          <Empty icon={view === 'followups' ? Repeat : CalendarDays} title="No appointments found" />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Date</th><th>Time</th><th>Patient ID</th><th>Patient</th><th>Mobile</th><th>Treatment</th><th>Dentist</th><th>Status</th><th>Tracking</th><th>Source</th></tr></thead>
              <tbody>
                {data.rows.map((a) => (
                  <tr key={a.id} className="cursor-pointer" onClick={() => setActive(a)}>
                    <td className="font-semibold">{fmtDate(a.appointment_date)}</td>
                    <td>{fmtTime(a.appointment_time)}</td>
                    <td className="font-mono text-xs text-brand-700">{a.patient_code || <Badge tone="amber">New</Badge>}</td>
                    <td className="font-semibold text-ink">{a.patient_name}</td>
                    <td>{a.mobile}</td>
                    <td>{a.treatment || '—'} {a.is_follow_up && <Badge tone="orange">Follow-up</Badge>}</td>
                    <td>{a.doctor_name}</td>
                    <td><StatusBadge status={a.status} /></td>
                    <td><TrackingBadge tracking={a.tracking} /></td>
                    <td className="capitalize text-xs">{a.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </div>
      <AppointmentActionsModal appointment={active} onClose={() => { setActive(null); if (focus) setParams({ view }); }} onChanged={() => reload(true)} />
      <NewAppointmentModal open={newOpen} onClose={() => setNewOpen(false)} onSaved={() => reload(true)} followUp={view === 'followups'} />
    </div>
  );
}

/* ---------------- Calendar: day / week / month ---------------- */
const STATUS_BG = {
  pending: 'bg-amber-100 text-amber-900 border-amber-300', scheduled: 'bg-sky-100 text-sky-900 border-sky-300', confirmed: 'bg-brand-100 text-brand-900 border-brand-300',
  visited: 'bg-emerald-100 text-emerald-900 border-emerald-300', not_visited: 'bg-rose-100 text-rose-900 border-rose-300', overdue: 'bg-rose-100 text-rose-900 border-rose-300',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-200 line-through', follow_up: 'bg-orange-100 text-orange-900 border-orange-300',
};

function startOfWeek(d) {
  return addDays(d, -((weekdayOf(d) + 6) % 7)); // Monday
}
function monthGrid(d) {
  const first = `${d.slice(0, 8)}01`;
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function CalendarView() {
  const { settings } = useSettings();
  const [mode, setMode] = useState('week');
  const [cursor, setCursor] = useState(todayStr());
  const [doctor, setDoctor] = useState('');
  const [active, setActive] = useState(null);
  const [newDate, setNewDate] = useState(null);
  const t = todayStr();

  const range = useMemo(() => {
    if (mode === 'day') return [cursor, cursor];
    if (mode === 'week') return [startOfWeek(cursor), addDays(startOfWeek(cursor), 6)];
    const g = monthGrid(cursor);
    return [g[0], g[41]];
  }, [mode, cursor]);
  const { data, loading, reload } = useApi(`/appointments/calendar${qs({ from: range[0], to: range[1], doctor })}`, { interval: 60000 });
  const byDate = useMemo(() => {
    const m = {};
    (data || []).forEach((a) => (m[a.appointment_date] = m[a.appointment_date] || []).push(a));
    return m;
  }, [data]);

  const step = (n) => setCursor((c) => (mode === 'day' ? addDays(c, n) : mode === 'week' ? addDays(c, 7 * n) : (() => { const d = new Date(`${c.slice(0, 8)}01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); })()));
  const title = mode === 'month'
    ? new Date(`${cursor}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : mode === 'week' ? `${fmtDate(range[0])} – ${fmtDate(range[1])}` : new Date(`${cursor}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  const Chip = ({ a }) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); setActive(a); }} className={`block w-full truncate rounded-lg border-l-4 px-2 py-1 text-left text-[11px] font-semibold ${STATUS_BG[a.status] || 'bg-slate-100'}`} title={`${fmtTime(a.appointment_time)} ${a.patient_name} · ${a.treatment || ''}`}>
      {fmtTime(a.appointment_time)} · {a.patient_name}
    </button>
  );

  // Slot rows for the day view, built from clinic hours.
  const daySlots = useMemo(() => {
    const day = settings.hours.days[weekdayOf(cursor)];
    if (!day?.open) return [];
    const stepMin = APPOINTMENT_INTERVAL_MINUTES;
    const out = [];
    day.sessions.forEach((s) => {
      const [sh, sm] = s.start.split(':').map(Number);
      const [eh, em] = s.end.split(':').map(Number);
      for (let m = Math.ceil((sh * 60 + sm) / stepMin) * stepMin; m + stepMin <= eh * 60 + em; m += stepMin) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    });
    return out;
  }, [cursor, settings.hours]);

  return (
    <div>
      <PageHeader title="Appointment Calendar" subtitle="Daily, weekly and monthly views. Click an empty day or slot to book." actions={<button type="button" className="btn-primary btn-sm" onClick={() => setNewDate(cursor >= t ? cursor : t)}><CalendarPlus className="h-4 w-4" /> Book appointment</button>} />
      <div className="admin-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <div className="flex items-center gap-1">
            <button type="button" className="btn-ghost btn-sm" onClick={() => step(-1)} aria-label="Previous"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setCursor(t)}>Today</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => step(1)} aria-label="Next"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <h2 className="font-display font-bold">{title}</h2>
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:flex-nowrap">
            <select className="input w-full min-w-0 py-1.5 sm:w-auto" value={doctor} onChange={(e) => setDoctor(e.target.value)} aria-label="Dentist">
              <option value="">All dentists</option>
              {settings.doctors.map((d) => <option key={d}>{d}</option>)}
            </select>
            <Tabs tabs={[{ key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]} value={mode} onChange={setMode} />
          </div>
        </div>
        {loading && !data && <Loading />}
        {mode === 'month' && (
          <div className="grid grid-cols-7 text-xs">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="border-b border-slate-100 bg-slate-50 px-2 py-2 font-semibold text-slate-500">{d}</div>)}
            {monthGrid(cursor).map((d) => {
              const list = byDate[d] || [];
              const inMonth = d.slice(0, 7) === cursor.slice(0, 7);
              return (
                <div key={d} onClick={() => d >= t && setNewDate(d)} className={`min-h-[64px] cursor-pointer border-b border-r md:min-h-[110px] border-slate-100 p-1.5 transition hover:bg-brand-50/30 ${inMonth ? '' : 'bg-slate-50/60 text-slate-400'}`}>
                  <button type="button" onClick={(e) => { e.stopPropagation(); setCursor(d); setMode('day'); }} className={`mb-1 grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${d === t ? 'bg-brand-700 text-white' : 'hover:bg-slate-100'}`}>{Number(d.slice(8))}</button>
                  {/* Phones: a count instead of name chips, which do not fit in a seventh of the screen. It opens the day view. */}
                  {list.length > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); setCursor(d); setMode('day'); }} className="block w-full rounded-md bg-brand-100 py-0.5 text-center text-[11px] font-bold text-brand-800 md:hidden" aria-label={`${list.length} appointments`}>{list.length}</button>}
                  <div className="hidden space-y-1 md:block">
                    {list.slice(0, 3).map((a) => <Chip key={a.id} a={a} />)}
                    {list.length > 3 && <button type="button" onClick={(e) => { e.stopPropagation(); setCursor(d); setMode('day'); }} className="text-[11px] font-semibold text-brand-700">+{list.length - 3} more</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {mode === 'week' && (
          <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-7 md:divide-x md:divide-y-0">
            {Array.from({ length: 7 }, (_, i) => addDays(range[0], i)).map((d) => {
              const list = byDate[d] || [];
              const day = settings.hours.days[weekdayOf(d)];
              return (
                <div key={d} className="p-2 md:min-h-[260px]" onClick={() => d >= t && day?.open && setNewDate(d)}>
                  <button type="button" onClick={(e) => { e.stopPropagation(); setCursor(d); setMode('day'); }} className={`mb-2 w-full rounded-xl px-2 py-1.5 text-left ${d === t ? 'bg-brand-700 text-white' : 'bg-slate-50'}`}>
                    <span className="block text-[11px] font-semibold uppercase opacity-80">{DAY_NAMES[weekdayOf(d)].slice(0, 3)}</span>
                    <span className="font-display text-lg font-bold">{Number(d.slice(8))}</span>
                  </button>
                  {!day?.open && <p className="mb-1 text-[11px] text-amber-700">{day?.note || 'Closed'}</p>}
                  <div className="space-y-1">{list.map((a) => <Chip key={a.id} a={a} />)}</div>
                </div>
              );
            })}
          </div>
        )}
        {mode === 'day' && (
          <div className="p-4">
            {daySlots.length === 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{settings.hours.days[weekdayOf(cursor)]?.note || 'Clinic closed on this day.'}</p>}
            <div className="divide-y divide-slate-100">
              {daySlots.map((s) => {
                const list = (byDate[cursor] || []).filter((a) => a.appointment_time === s);
                const free = !list.some((a) => ['pending', 'scheduled', 'confirmed', 'follow_up'].includes(a.status));
                return (
                  <div key={s} className="flex items-center gap-2 py-2 sm:gap-4">
                    <span className="w-16 shrink-0 sm:w-20 text-sm font-semibold text-slate-500">{fmtTime(s)}</span>
                    <div className="flex flex-1 flex-wrap gap-2">
                      {list.map((a) => (
                        <button key={a.id} type="button" onClick={() => setActive(a)} className={`rounded-xl border-l-4 px-3 py-2 text-left text-sm ${STATUS_BG[a.status] || ''}`}>
                          <b>{a.patient_name}</b> {a.patient_code && <span className="font-mono text-xs">· {a.patient_code}</span>}
                          <span className="block text-xs opacity-80">{a.treatment || 'Consultation'}</span>
                        </button>
                      ))}
                      {free && cursor >= t && <button type="button" onClick={() => setNewDate(cursor)} className="rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs font-semibold text-slate-400 hover:border-brand-400 hover:text-brand-700">+ Book</button>}
                    </div>
                    {list.length > 0 && <StatusBadge status={list[0].status} />}
                  </div>
                );
              })}
            </div>
            {(byDate[cursor] || []).filter((a) => !daySlots.includes(a.appointment_time)).map((a) => (
              <button key={a.id} type="button" onClick={() => setActive(a)} className="mt-2 block text-sm text-slate-600 underline">{fmtTime(a.appointment_time)} · {a.patient_name} (outside current hours)</button>
            ))}
          </div>
        )}
      </div>
      <AppointmentActionsModal appointment={active} onClose={() => setActive(null)} onChanged={() => reload(true)} />
      <NewAppointmentModal open={!!newDate} date={newDate} onClose={() => setNewDate(null)} onSaved={() => reload(true)} />
    </div>
  );
}
