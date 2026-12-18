import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw, Mail, MailOpen } from 'lucide-react';
import { api, qs } from '../../lib/api.js';
import { announceChange, useApi } from '../../lib/hooks.js';
import { cap, fmtDate, fmtDateTime, fmtTime } from '../../lib/format.js';
import { notifDot } from '../../components/admin/AdminLayout.jsx';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Pagination, Tabs, useToast } from '../../components/admin/ui.jsx';

const TYPE_GROUPS = [
  { key: '', label: 'All types' },
  { key: 'new_booking', label: 'Online bookings' },
  { key: 'appointment_today,appointment_reminder,appointment_upcoming', label: 'Appointments' },
  { key: 'missed_appointment,follow_up_missed', label: 'Missed' },
  { key: 'follow_up_due,follow_up_scheduled', label: 'Follow-ups' },
  { key: 'payment_pending', label: 'Payments' },
  { key: 'new_patient,contact_message', label: 'Patients & enquiries' },
];

export default function Notifications() {
  const navigate = useNavigate();
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useApi(`/notifications${qs({ filter: filter === 'unread' ? 'unread' : '', type, page, limit: 30 })}`, { interval: 30000 });
  useEffect(() => setPage(1), [filter, type]);

  const act = async (fn) => {
    await fn();
    reload(true);
    announceChange();
  };
  const process = async () => {
    setBusy(true);
    try {
      await api.post('/notifications/process');
      toast('Reminders checked against today’s date');
      reload(true);
    } finally {
      setBusy(false);
    }
  };
  const open = (n) => {
    if (!n.is_read) api.post(`/notifications/${n.id}/read`).then(() => reload(true));
    if (n.appointment_id) navigate(`/admin/appointments?view=all&focus=${n.appointment_id}`);
    else if (n.patient_id) navigate(`/admin/patients/${n.patient_id}`);
    else if (n.type === 'contact_message') navigate('/admin/settings?tab=messages');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        subtitle="Reminders are generated automatically from appointment and follow-up dates"
        actions={
          <>
            <button type="button" className="btn-secondary btn-sm" onClick={process} disabled={busy}><RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> Check now</button>
            <button type="button" className="btn-primary btn-sm" disabled={!data?.unread} onClick={() => act(() => api.post('/notifications/read-all'))}><CheckCheck className="h-4 w-4" /> Mark all as read</button>
          </>
        }
      />
      <Card
        bodyClass="p-0"
        title={<span className="flex items-center gap-2">History {data && <Badge tone={data.unread ? 'red' : 'gray'}>{data.unread} unread</Badge>}</span>}
        actions={<Tabs tabs={[{ key: 'all', label: 'All' }, { key: 'unread', label: 'Unread' }]} value={filter} onChange={setFilter} />}
      >
        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 p-3">
          {TYPE_GROUPS.map((g) => (
            <button key={g.label} type="button" onClick={() => setType(g.key)} className={`rounded-full px-3 py-1 text-xs font-semibold transition ${type === g.key ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
              {g.label}
            </button>
          ))}
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? (
          <Loading />
        ) : !data?.rows.length ? (
          <Empty icon={Bell} title="No notifications" text={filter === 'unread' ? 'You’re all caught up.' : 'New bookings, reminders and follow-ups will appear here.'} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.rows.map((n) => (
              <li key={n.id} className={`flex items-start gap-3 px-5 py-4 ${n.is_read ? '' : 'bg-brand-50/40'}`}>
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${notifDot(n.type)}`} />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => open(n)}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`text-sm ${n.is_read ? 'font-medium text-slate-700' : 'font-bold text-ink'}`}>{n.title}</span>
                    {n.priority === 'high' && <Badge tone="red">High priority</Badge>}
                    <Badge tone="gray">{cap(n.type)}</Badge>
                  </span>
                  {n.message && <span className="mt-0.5 block text-sm text-slate-600">{n.message}</span>}
                  <span className="mt-1 block text-xs text-slate-400">
                    {fmtDateTime(n.created_at)}
                    {n.patient_code && ` · ${n.patient_name} (${n.patient_code})`}
                    {n.appointment_date && ` · Appointment ${fmtDate(n.appointment_date)} ${fmtTime(n.appointment_time)}${n.appointment_status ? ` (${cap(n.appointment_status)})` : ''}`}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-sm shrink-0"
                  title={n.is_read ? 'Mark as unread' : 'Mark as read'}
                  onClick={() => act(() => api.post(`/notifications/${n.id}/${n.is_read ? 'unread' : 'read'}`))}
                >
                  {n.is_read ? <Mail className="h-4 w-4" /> : <MailOpen className="h-4 w-4" />}
                </button>
              </li>
            ))}
          </ul>
        )}
        {data && <Pagination page={page} limit={30} total={data.total} onPage={setPage} />}
      </Card>
    </div>
  );
}
