import { useState } from 'react';
import { useApi } from '../../lib/hooks.js';
import { FileSpreadsheet, Eye, FileText } from 'lucide-react';
import { api, fileUrl, qs } from '../../lib/api.js';
import { addDays, fmtDate, inr, todayStr } from '../../lib/format.js';
import { Card, Empty, ErrorBox, Loading, PageHeader, downloadFile } from '../../components/admin/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const REPORTS = [
  { key: 'patients', label: 'Patient records', group: 'Patients', desc: 'Full patient list with balances', noRange: true },
  { key: 'patient-registrations', label: 'Patient registrations', group: 'Patients', desc: 'New patients registered in the range' },
  { key: 'appointments', label: 'Appointments', group: 'Appointments', desc: 'All appointments in the range' },
  { key: 'missed', label: 'Missed appointments', group: 'Appointments', desc: 'Not visited / no-show' },
  { key: 'followups', label: 'Follow-ups', group: 'Appointments', desc: 'Follow-up visits and their tracking status' },
  { key: 'treatments', label: 'Treatments performed', group: 'Clinical', desc: 'Procedures, teeth and medicines' },
  { key: 'transactions', label: 'Transactions', group: 'Finance', desc: 'Every payment with status' },
  { key: 'daily-collection', label: 'Daily collection', group: 'Finance', desc: 'Day-wise collection by method' },
  { key: 'monthly-collection', label: 'Monthly collection', group: 'Finance', desc: 'Month-wise collection by method' },
  { key: 'revenue', label: 'Revenue', group: 'Finance', desc: 'Revenue from successful payments' },
  { key: 'payment-methods', label: 'Payment methods', group: 'Finance', desc: 'Share of each payment method' },
  { key: 'billing-categories', label: 'Billing by category', group: 'Finance', desc: 'Treatment charges vs lab/other expenses vs medicines' },
  { key: 'outstanding', label: 'Outstanding balances', group: 'Finance', desc: 'Unpaid and partly paid invoices', noRange: true },
];

const PRESETS = [
  ['Today', () => [todayStr(), todayStr()]],
  ['Last 7 days', () => [addDays(todayStr(), -6), todayStr()]],
  ['Last 30 days', () => [addDays(todayStr(), -29), todayStr()]],
  ['This month', () => [`${todayStr().slice(0, 7)}-01`, todayStr()]],
  ['This year', () => [`${todayStr().slice(0, 4)}-01-01`, todayStr()]],
];

function cell(v, type) {
  if (v === null || v === undefined || v === '') return '—';
  if (type === 'money') return inr(v, 2);
  if (type === 'date') return fmtDate(v);
  if (type === 'percent') return `${v}%`;
  return String(v);
}

export default function Reports() {
  // Staff can preview reports on screen; downloading (Excel or PDF) is for the admin only, and the API enforces it.
  const { isAdmin } = useAuth();
  const [type, setType] = useState('appointments');
  const [range, setRange] = useState({ from: addDays(todayStr(), -29), to: todayStr() });
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // The server decides which reports this user may run (finance reports are admin-only).
  const allowed = useApi('/reports');
  const available = REPORTS.filter((r) => !allowed.data || allowed.data.includes(r.key));
  const def = available.find((r) => r.key === type) || available[0];
  const params = def.noRange ? {} : range;

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setPreview(await api.get(`/reports/${type}${qs(params)}`));
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };
  const groups = [...new Set(available.map((r) => r.group))];

  return (
    <div className="space-y-6">
      <PageHeader title={isAdmin ? 'Reports & Export Centre' : 'Reports'} subtitle={isAdmin ? 'Preview any report, then download it as a formatted Excel workbook' : 'Preview reports on screen'} />
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <Card title="Choose a report" bodyClass="p-2">
          {groups.map((g) => (
            <div key={g} className="mb-2">
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{g}</p>
              {available.filter((r) => r.group === g).map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => { setType(r.key); setPreview(null); }}
                  className={`w-full rounded-xl px-3 py-2 text-left transition ${type === r.key ? 'bg-brand-50 text-brand-800' : 'hover:bg-slate-50'}`}
                >
                  <span className="block text-sm font-semibold">{r.label}</span>
                  <span className="block text-xs text-slate-500">{r.desc}</span>
                </button>
              ))}
            </div>
          ))}
        </Card>
        <div className="space-y-6">
          <Card title={def.label}>
            {def.noRange ? (
              <p className="text-sm text-slate-500">This report covers all current records, so no date range is needed.</p>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-medium text-slate-600">From</span>
                  <input type="date" className="input" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-medium text-slate-600">To</span>
                  <input type="date" className="input" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map(([label, fn]) => (
                    <button key={label} type="button" className="btn-ghost btn-sm" onClick={() => { const [from, to] = fn(); setRange({ from, to }); }}>{label}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn-secondary" onClick={load} disabled={loading}><Eye className="h-4 w-4" /> Preview</button>
              {isAdmin && <button type="button" className="btn-primary" onClick={() => downloadFile(fileUrl(`/reports/${type}${qs({ ...params, format: 'xlsx' })}`))}><FileSpreadsheet className="h-4 w-4" /> Download Excel</button>}
              {isAdmin && type === 'outstanding' && (
                <a className="btn-secondary" href={fileUrl('/invoices/outstanding/statement.pdf')} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" /> Outstanding statement PDF</a>
              )}
            </div>
          </Card>
          <ErrorBox error={error} onRetry={load} />
          {loading && <Loading />}
          {!loading && preview && preview.map((s) => (
            <Card key={s.title} title={s.title} bodyClass="p-0" actions={<span className="text-xs text-slate-500">{s.totalRows} rows{s.totalRows > 500 ? ' · preview shows the first 500' : ''}</span>}>
              <p className="border-b border-slate-100 px-5 py-2 text-xs text-slate-500">{s.subtitle}</p>
              {!s.rows.length ? (
                <Empty title="No records for this report" text="Try a wider date range." />
              ) : (
                <div className="table-wrap max-h-[60vh] overflow-auto">
                  <table className="tbl">
                    <thead className="sticky top-0 bg-white">
                      <tr>{s.columns.map((c) => <th key={c.key} className={c.type === 'money' || c.type === 'number' ? 'text-right' : ''}>{c.header}</th>)}</tr>
                    </thead>
                    <tbody>
                      {s.rows.map((row, i) => (
                        <tr key={i}>
                          {s.columns.map((c) => <td key={c.key} className={c.type === 'money' || c.type === 'number' ? 'text-right tabular-nums' : ''}>{cell(row[c.key], c.type)}</td>)}
                        </tr>
                      ))}
                      {s.totals && (
                        <tr className="bg-slate-50 font-semibold">
                          {s.columns.map((c) => <td key={c.key} className={c.type === 'money' || c.type === 'number' ? 'text-right' : ''}>{s.totals[c.key] !== undefined ? cell(s.totals[c.key], c.type) : ''}</td>)}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
