import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  CalendarPlus, CreditCard, Download, Edit3, Eye, FilePlus2, FileSpreadsheet, History, Printer, Stethoscope, Trash2, UserPlus, Users, Receipt, Pill, CalendarDays, Wallet, NotebookPen, Repeat, ClipboardList,
} from 'lucide-react';
import { api, fileUrl, qs } from '../../lib/api.js';
import { announceChange, useApi, useDebounced } from '../../lib/hooks.js';
import { METHODS, cap, fmtDate, fmtDateTime, fmtTime, inr, todayStr } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  Badge, Card, Empty, ErrorBox, Input, Loading, Modal, PageHeader, Pagination, PatientPicker, SearchBox, Select, StatusBadge, Tabs, Textarea, TrackingBadge, downloadFile, useConfirm, useToast,
} from '../../components/admin/ui.jsx';
import { AppointmentActionsModal, NewAppointmentModal, PaymentModal } from '../../components/admin/modals.jsx';
import { BilledCell, TreatmentModal } from './Treatments.jsx';
import { checkIndianMobile } from '../../lib/phone.js';

/* ---------------- List ---------------- */
export function PatientsList() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ status: '', balance: '', from: '', to: '', sort: 'newest' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set());
  const ds = useDebounced(search);
  const query = { search: ds, ...filters, page, limit: 25 };
  const { data, error, loading, reload } = useApi(`/patients${qs(query)}`);
  useEffect(() => setPage(1), [ds, filters]);

  const toggle = (id) => setSelected((s) => {
    const n = new Set(s);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const allOnPage = data?.rows.length > 0 && data.rows.every((r) => selected.has(r.id));
  // Exports are admin-only (Update 5): staff see no export options and the API refuses them too.
  const { isAdmin } = useAuth();
  const exportUrl = (extra) => fileUrl(`/reports/patients${qs({ format: 'xlsx', ...extra })}`);
  const filtered = ds || filters.status || filters.balance || filters.from || filters.to;

  return (
    <div>
      <PageHeader
        title="All Patients"
        subtitle="Search by Patient ID, name or mobile number"
        actions={
          <>
            {isAdmin && <div className="relative">
              <details className="group">
                <summary className="btn-secondary btn-sm cursor-pointer list-none">
                  <FileSpreadsheet className="h-4 w-4" /> Export to Excel
                </summary>
                <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-soft">
                  <button type="button" className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => downloadFile(exportUrl({}))}>All patient records</button>
                  <button type="button" className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:text-slate-300" disabled={!selected.size} onClick={() => downloadFile(exportUrl({ ids: [...selected].join(',') }))}>Selected patients ({selected.size})</button>
                  <button type="button" className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:text-slate-300" disabled={!filtered} onClick={() => downloadFile(exportUrl({ search: ds, status: filters.status, balance: filters.balance, from: filters.from, to: filters.to }))}>Filtered records</button>
                  <button type="button" className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => downloadFile(fileUrl('/reports/treatments?format=xlsx&from=2000-01-01'))}>All treatment history</button>
                  <button type="button" className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => downloadFile(fileUrl('/reports/appointments?format=xlsx&from=2000-01-01&to=2100-01-01'))}>All appointment history</button>
                </div>
              </details>
            </div>}
            <Link to="/admin/patients/new" className="btn-primary btn-sm">
              <UserPlus className="h-4 w-4" /> Add New Patient
            </Link>
          </>
        }
      />
      <div className="admin-card">
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 p-4 md:grid-cols-6">
          <SearchBox value={search} onChange={setSearch} placeholder="Patient ID, name or mobile" className="col-span-2" />
          <select className="input" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Status">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select className="input" value={filters.balance} onChange={(e) => setFilters({ ...filters, balance: e.target.value })} aria-label="Balance">
            <option value="">Any balance</option>
            <option value="outstanding">With outstanding balance</option>
          </select>
          <input type="date" className="input" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} aria-label="Registered from" title="Registered from" />
          <input type="date" className="input" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} aria-label="Registered to" title="Registered to" />
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? (
          <Loading />
        ) : data?.rows.length === 0 ? (
          <Empty icon={Users} title="No patients found" text={filtered ? 'Try a different search or filter.' : 'Register your first patient to get started.'} action={<Link to="/admin/patients/new" className="btn-primary btn-sm">Add New Patient</Link>} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-8">
                    <input type="checkbox" checked={allOnPage} onChange={() => setSelected((s) => { const n = new Set(s); data.rows.forEach((r) => (allOnPage ? n.delete(r.id) : n.add(r.id))); return n; })} aria-label="Select all on page" />
                  </th>
                  <th>Patient ID</th>
                  <th>Patient Name</th>
                  <th>Mobile</th>
                  <th>Registered</th>
                  <th>Last Visit</th>
                  <th>Next Appointment</th>
                  <th className="text-right">Billed</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Outstanding</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data?.rows.map((p) => (
                  <tr key={p.id} className="cursor-pointer" onClick={() => navigate(`/admin/patients/${p.id}`)}>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.full_name}`} />
                    </td>
                    <td className="font-mono text-xs font-semibold text-brand-700">{p.patient_code}</td>
                    <td>
                      <span className="font-semibold text-ink">{p.full_name}</span>
                      {p.shared_mobile && <Badge tone="sky" className="ml-1.5">Shared no.</Badge>}
                      <span className="block text-xs text-slate-400">{[cap(p.gender), p.age != null && `${p.age} yrs`].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td>{p.mobile}</td>
                    <td>{fmtDate(p.registration_date)}</td>
                    <td>{fmtDate(p.last_visit)}</td>
                    <td>{p.next_appointment ? fmtDate(p.next_appointment) : '—'}</td>
                    <td className="text-right">{inr(p.total_billed)}</td>
                    <td className="text-right text-emerald-700">{inr(p.total_paid)}</td>
                    <td className={`text-right font-semibold ${p.outstanding > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{inr(Math.max(0, p.outstanding))}</td>
                    <td><StatusBadge status={p.status} /></td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Link to={`/admin/patients/${p.id}`} className="btn-ghost btn-sm" title="View profile"><Eye className="h-4 w-4" /></Link>
                        <Link to={`/admin/patients/${p.id}/edit`} className="btn-ghost btn-sm" title="Edit details"><Edit3 className="h-4 w-4" /></Link>
                        <Link to={`/admin/patients/${p.id}?tab=treatments`} className="btn-ghost btn-sm" title="Treatment history"><Stethoscope className="h-4 w-4" /></Link>
                        <Link to={`/admin/patients/${p.id}?tab=appointments`} className="btn-ghost btn-sm" title="Appointment history"><CalendarDays className="h-4 w-4" /></Link>
                        <Link to={`/admin/patients/${p.id}?tab=billing`} className="btn-ghost btn-sm" title="Billing history"><Receipt className="h-4 w-4" /></Link>
                        <Link to={`/admin/patients/${p.id}?tab=payments`} className="btn-ghost btn-sm" title="Payment history"><CreditCard className="h-4 w-4" /></Link>
                        {isAdmin && <a href={fileUrl(`/patients/${p.id}/record.pdf?download=1`)} className="btn-ghost btn-sm" title="Download patient record"><Download className="h-4 w-4" /></a>}
                        {isAdmin && <a href={fileUrl(`/patients/${p.id}/record.pdf`)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" title="Print patient record"><Printer className="h-4 w-4" /></a>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </div>
    </div>
  );
}

/* ---------------- Add / edit ---------------- */
const EMPTY = { full_name: '', mobile: '', alt_mobile: '', email: '', gender: '', age: '', address: '', registration_date: '', medical_history: '', allergies: '', conditions: '', emergency_contact_name: '', emergency_contact_phone: '', notes: '', status: 'active' };

/** Client-side checks mirror the server so staff see problems before saving (the server checks again). */
function validatePatient(f) {
  const e = {};
  if (!f.full_name.trim()) e.full_name = 'Enter the patient name';
  const m = checkIndianMobile(f.mobile);
  if (!m.ok) e.mobile = m.error;
  for (const k of ['alt_mobile', 'emergency_contact_phone']) {
    if (String(f[k] || '').trim()) {
      const r = checkIndianMobile(f[k]);
      if (!r.ok) e[k] = r.error;
    }
  }
  const a = String(f.age ?? '').trim();
  if (!a) e.age = 'Enter the patient age';
  else if (!/^\d{1,3}$/.test(a)) e.age = 'Age must be a whole number';
  else if (Number(a) > 120) e.age = 'Enter an age between 0 and 120';
  return e;
}

export function PatientForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const editing = !!id;
  const [f, setF] = useState(() => ({ ...EMPTY, registration_date: todayStr(), full_name: params.get('name') || '', mobile: params.get('mobile') || '', email: params.get('email') || '' }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [dupes, setDupes] = useState([]);
  const [sharedPrompt, setSharedPrompt] = useState(null);
  const [loaded, setLoaded] = useState(!editing);

  useEffect(() => {
    if (!editing) return;
    api.get(`/patients/${id}`).then(({ patient }) => {
      setF(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, patient[k] ?? ''])));
      setLoaded(true);
    });
  }, [editing, id]);

  const dm = useDebounced(f.mobile, 400);
  useEffect(() => {
    if (!checkIndianMobile(dm).ok) return setDupes([]);
    api.get(`/patients/check-duplicate?mobile=${encodeURIComponent(dm)}${editing ? `&exclude=${id}` : ''}`).then((d) => setDupes(d.matches)).catch(() => {});
  }, [dm, editing, id]);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function save(confirmShared = false) {
    const local = validatePatient(f);
    if (Object.keys(local).length) {
      setErrors({ ...local, _: 'Please correct the highlighted fields.' });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const body = { ...f, confirm_shared_mobile: confirmShared || undefined, from_appointment_id: params.get('from_appointment') || undefined };
      const p = editing ? await api.put(`/patients/${id}`, body) : await api.post('/patients', body);
      toast(editing ? 'Patient details updated' : `Patient registered as ${p.patient_code}`);
      announceChange();
      navigate(`/admin/patients/${p.id}`);
    } catch (e) {
      if (e.status === 409 && e.data?.sharedMobile) setSharedPrompt(e.data.matches);
      else setErrors({ ...e.fields, _: e.message });
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return <Loading />;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={editing ? 'Edit patient' : 'Add New Patient'} subtitle={editing ? 'Update patient details' : 'A unique Patient ID is generated automatically when you save.'} />
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-6" noValidate>
        <Card title="Personal information">
          <div className="grid gap-4 md:grid-cols-3">
            <Input label="Full Name" required className="md:col-span-2" value={f.full_name} onChange={set('full_name')} error={errors.full_name} />
            <Select label="Gender" value={f.gender || ''} onChange={set('gender')} error={errors.gender}>
              <option value="">Select</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
            </Select>
            <div>
              <Input label="Mobile Number" required value={f.mobile} onChange={set('mobile')} onBlur={() => f.mobile && setErrors((x) => ({ ...x, mobile: checkIndianMobile(f.mobile).ok ? undefined : checkIndianMobile(f.mobile).error }))} error={errors.mobile} inputMode="tel" maxLength={16} placeholder="10-digit mobile, e.g. 98xxxxxxxx" hint={checkIndianMobile(f.mobile).ok ? 'Format looks valid. Not verified: the number has not been confirmed by OTP.' : '10 digits, starting 6–9. +91 is optional.'} />
              {dupes.length > 0 && (
                <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
                  Already used by {dupes.map((d) => `${d.full_name} (${d.patient_code})`).join(', ')}
                </p>
              )}
            </div>
            <Input label="Alternate Mobile Number" value={f.alt_mobile || ''} onChange={set('alt_mobile')} error={errors.alt_mobile} inputMode="tel" />
            <Input label="Email Address" type="email" value={f.email || ''} onChange={set('email')} error={errors.email} />
            <Input label="Age (years)" required type="number" inputMode="numeric" min={0} max={120} step={1} value={f.age ?? ''} onChange={(e) => setF((x) => ({ ...x, age: e.target.value.replace(/[^\d]/g, '').slice(0, 3) }))} error={errors.age} />
            <Input label="Registration Date" type="date" value={f.registration_date || ''} onChange={set('registration_date')} error={errors.registration_date} />
            <Textarea label="Full Address" className="md:col-span-2" value={f.address || ''} onChange={set('address')} error={errors.address} />
            <Select label="Patient Status" value={f.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
        </Card>
        <Card title="Medical information">
          <div className="grid gap-4 md:grid-cols-3">
            <Textarea label="Medical History" value={f.medical_history || ''} onChange={set('medical_history')} />
            <Textarea label="Allergies" value={f.allergies || ''} onChange={set('allergies')} />
            <Textarea label="Existing Medical Conditions" value={f.conditions || ''} onChange={set('conditions')} />
          </div>
        </Card>
        <Card title="Emergency contact & notes">
          <div className="grid gap-4 md:grid-cols-3">
            <Input label="Emergency Contact Name" value={f.emergency_contact_name || ''} onChange={set('emergency_contact_name')} />
            <Input label="Emergency Contact Phone" value={f.emergency_contact_phone || ''} onChange={set('emergency_contact_phone')} error={errors.emergency_contact_phone} inputMode="tel" />
            <Textarea label="Additional Notes" className="md:col-span-3" value={f.notes || ''} onChange={set('notes')} />
          </div>
        </Card>
        {errors._ && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{errors._}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={() => navigate(-1)}>Cancel</button>
          <button className="btn-primary" disabled={saving}>{editing ? 'Save changes' : 'Register patient'}</button>
        </div>
      </form>
      <Modal open={!!sharedPrompt} onClose={() => setSharedPrompt(null)} title="Shared mobile number?" size="sm" footer={<><button type="button" className="btn-ghost" onClick={() => setSharedPrompt(null)}>Go back</button><button type="button" className="btn-primary" onClick={() => { setSharedPrompt(null); save(true); }}>Yes, it is a shared family number</button></>}>
        <p className="text-sm text-slate-600">This mobile number is already registered to:</p>
        <ul className="mt-3 space-y-1.5">
          {sharedPrompt?.map((m) => (
            <li key={m.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm"><b>{m.full_name}</b> · <span className="font-mono text-brand-700">{m.patient_code}</span></li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-600">If this is a different person who shares a family phone, confirm to register them with their own Patient ID. If it is the same person, go back and open their existing record instead.</p>
      </Modal>
    </div>
  );
}

/* ---------------- Profile ---------------- */
export function PatientProfile() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const { data, error, loading, reload } = useApi(`/patients/${id}`);
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const [modal, setModal] = useState(null);
  const [activeAppt, setActiveAppt] = useState(null);
  const [editTreatment, setEditTreatment] = useState(null);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const { patient: p, appointments, treatments, medications, invoices, payments, timeline, nextVisit } = data;
  const refresh = () => reload(true);

  const del = async () => {
    if (!(await confirm({ title: 'Delete patient?', message: `${p.full_name} (${p.patient_code}) will be removed from active lists. The record and Patient ID are kept for audit and the ID is never reused.`, danger: true, confirmLabel: 'Delete' }))) return;
    await api.del(`/patients/${p.id}`);
    toast('Patient deleted');
    announceChange();
    navigate('/admin/patients');
  };

  const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'timeline', label: 'Full History', count: timeline.length },
    { key: 'appointments', label: 'Appointments', count: appointments.length },
    { key: 'treatments', label: 'Treatments', count: treatments.length },
    { key: 'medicines', label: 'Medicines', count: medications.length },
    { key: 'billing', label: 'Billing', count: invoices.length },
    { key: 'payments', label: 'Payments', count: payments.length },
  ];
  const tlIcon = { registration: UserPlus, appointment: CalendarDays, treatment: Stethoscope, medication: Pill, invoice: Receipt, payment: CreditCard };

  return (
    <div>
      {p.deleted_at && <p className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">This patient was deleted on {fmtDateTime(p.deleted_at)}.</p>}
      <div className="admin-card mb-6 overflow-hidden">
        <div className="bg-brand-700 px-6 py-5 text-white">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15 font-display text-2xl font-extrabold">{p.full_name[0]}</span>
              <div>
                <h1 className="font-display text-2xl font-extrabold text-white">{p.full_name}</h1>
                <p className="text-sm text-brand-50">
                  <span className="font-mono font-semibold">{p.patient_code}</span> · {p.mobile} {p.age != null && `· ${p.age} yrs`} {p.gender && `· ${cap(p.gender)}`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setModal('appt')} className="btn btn-sm bg-white text-brand-800 hover:bg-brand-50"><CalendarPlus className="h-4 w-4" /> Book</button>
              <button type="button" onClick={() => setModal('treatment')} className="btn btn-sm bg-white/15 text-white hover:bg-white/25"><Stethoscope className="h-4 w-4" /> Add treatment</button>
              <Link to={`/admin/billing/new?patient=${p.id}`} className="btn btn-sm bg-white/15 text-white hover:bg-white/25"><FilePlus2 className="h-4 w-4" /> Invoice</Link>
              <button type="button" onClick={() => setModal('pay')} className="btn btn-sm bg-white/15 text-white hover:bg-white/25"><CreditCard className="h-4 w-4" /> Receive payment</button>
              <Link to={`/admin/patients/${p.id}/edit`} className="btn btn-sm bg-white/15 text-white hover:bg-white/25"><Edit3 className="h-4 w-4" /> Edit</Link>
              {isAdmin && <a href={fileUrl(`/patients/${p.id}/record.pdf?download=1`)} className="btn btn-sm bg-white/15 text-white hover:bg-white/25"><Download className="h-4 w-4" /> Record</a>}
              {isAdmin && <a href={fileUrl(`/patients/${p.id}/record.pdf`)} target="_blank" rel="noreferrer" className="btn btn-sm bg-white/15 text-white hover:bg-white/25"><Printer className="h-4 w-4" /> Print</a>}
              {isAdmin && !p.deleted_at && <button type="button" onClick={del} className="btn btn-sm bg-rose-500/80 text-white hover:bg-rose-600"><Trash2 className="h-4 w-4" /></button>}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 md:grid-cols-5 md:divide-y-0">
          {[
            ['Total billed', inr(p.total_billed, 2)],
            ['Total paid', inr(p.total_paid, 2), 'text-emerald-700'],
            ['Outstanding balance', inr(Math.max(0, p.outstanding), 2), p.outstanding > 0 ? 'text-rose-600' : ''],
            ['Last visit', fmtDate(p.last_visit)],
            ['Next visit', nextVisit ? fmtDate(nextVisit) : p.next_appointment ? fmtDate(p.next_appointment) : '—', 'text-brand-700'],
          ].map(([k, v, cls]) => (
            <div key={k} className="px-5 py-3">
              <p className="text-xs text-slate-500">{k}</p>
              <p className={`font-display text-lg font-bold ${cls || ''}`}>{v}</p>
            </div>
          ))}
        </div>
      </div>

      <Tabs tabs={TABS} value={tab} onChange={(k) => setParams({ tab: k })} />
      <div className="mt-4">
        {tab === 'overview' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Personal information" className="lg:col-span-2">
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                {[
                  ['Patient ID', p.patient_code], ['Full name', p.full_name], ['Mobile', p.mobile], ['Alternate mobile', p.alt_mobile], ['Email', p.email], ['Gender', cap(p.gender)],
                  ['Age', p.age != null ? `${p.age} years` : null], ['Registration date', fmtDate(p.registration_date)], ['Address', p.address],
                  ['Emergency contact', [p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join(' · ')], ['Status', cap(p.status)], ['Shared family number', p.shared_mobile ? 'Yes' : 'No'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd className="font-medium text-ink">{v || '—'}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <Card title="Medical history">
              <dl className="space-y-4 text-sm">
                {[['Medical history', p.medical_history], ['Allergies', p.allergies], ['Existing conditions', p.conditions], ['Additional notes', p.notes]].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd className={`whitespace-pre-line font-medium ${k === 'Allergies' && v ? 'text-rose-700' : 'text-ink'}`}>{v || '—'}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <Card title="Follow-up history" className="lg:col-span-3" bodyClass="p-0">
              {appointments.filter((a) => a.is_follow_up).length === 0 ? (
                <Empty icon={Repeat} title="No follow-ups yet" text="Set a next visit date when completing a treatment or visit." />
              ) : (
                <ApptTable rows={appointments.filter((a) => a.is_follow_up)} onOpen={setActiveAppt} />
              )}
            </Card>
          </div>
        )}
        {tab === 'timeline' && (
          <Card title="Complete chronological history">
            <ol className="relative ml-3 border-l-2 border-slate-100">
              {timeline.map((t, i) => {
                const I = tlIcon[t.type] || History;
                return (
                  <li key={i} className="mb-5 ml-6">
                    <span className="absolute -left-[15px] grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-brand-700 ring-4 ring-white">
                      <I className="h-3.5 w-3.5" />
                    </span>
                    <p className="text-xs font-semibold text-slate-400">{fmtDate(t.date)} {t.time && `· ${fmtTime(t.time)}`}</p>
                    <p className="font-semibold text-ink">{t.title}</p>
                    {t.detail && <p className="text-sm text-slate-500">{t.detail}</p>}
                  </li>
                );
              })}
            </ol>
          </Card>
        )}
        {tab === 'appointments' && (
          <Card title="Appointment timeline" bodyClass="p-0" actions={<>{isAdmin && <a className="btn-ghost btn-sm" href={fileUrl(`/reports/appointments?format=xlsx&patient_id=${p.id}`)}><FileSpreadsheet className="h-4 w-4" /> Export</a>}<button type="button" className="btn-primary btn-sm" onClick={() => setModal('appt')}><CalendarPlus className="h-4 w-4" /> Book</button></>}>
            {appointments.length ? <ApptTable rows={appointments} onOpen={setActiveAppt} /> : <Empty icon={CalendarDays} title="No appointments yet" />}
          </Card>
        )}
        {tab === 'treatments' && (
          <Card title="Treatment history" bodyClass="p-0" actions={<>{isAdmin && <a className="btn-ghost btn-sm" href={fileUrl(`/reports/treatments?format=xlsx&patient_id=${p.id}`)}><FileSpreadsheet className="h-4 w-4" /> Export</a>}<button type="button" className="btn-primary btn-sm" onClick={() => setModal('treatment')}><Stethoscope className="h-4 w-4" /> Add treatment</button></>}>
            {treatments.length > 0 && (
              <div className="grid grid-cols-2 gap-3 border-b border-line p-4 text-sm sm:grid-cols-4">
                {[
                  ['Treatments', treatments.length],
                  ['Completed', treatments.filter((t) => t.status === 'completed').length],
                  ['Total treatment cost', inr(treatments.reduce((a, t) => a + Number(t.estimated_cost || 0), 0), 2)],
                  ['Not billed yet', inr(treatments.filter((t) => !t.invoice_id && t.status !== 'planned').reduce((a, t) => a + Number(t.estimated_cost || 0), 0), 2)],
                ].map(([k, v]) => <div key={k}><p className="text-xs text-slate-500">{k}</p><p className="font-bold text-ink">{v}</p></div>)}
              </div>
            )}
            {treatments.length ? (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Treatment</th><th>Tooth</th><th>Description / clinical notes</th><th>Doctor</th><th>Status</th><th className="text-right">Treatment cost</th><th>Invoice</th><th>Next visit</th><th /></tr></thead>
                  <tbody>
                    {treatments.map((t) => (
                      <tr key={t.id}>
                        <td>{fmtDate(t.treatment_date)}</td>
                        <td className="font-semibold">{t.treatment_name}</td>
                        <td>{t.tooth_number || '—'}</td>
                        <td className="max-w-sm whitespace-normal text-xs">{[t.description, t.clinical_notes].filter(Boolean).join(' · ') || '—'}</td>
                        <td>{t.dentist_name || '—'}</td>
                        <td><StatusBadge status={t.status} /></td>
                        <td className="text-right">{inr(t.estimated_cost, 2)}</td>
                        <td><BilledCell t={t} /></td>
                        <td>{fmtDate(t.next_visit_date)}</td>
                        <td><button type="button" className="btn-ghost btn-sm" title="Edit treatment" aria-label="Edit treatment" onClick={() => setEditTreatment(t)}><Edit3 className="h-4 w-4" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon={Stethoscope} title="No treatments recorded" />
            )}
          </Card>
        )}
        {tab === 'medicines' && (
          <Card title="Prescribed medicines" bodyClass="p-0">
            {medications.length ? (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Instructions</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th className="text-right">Total</th><th>Invoice</th></tr></thead>
                  <tbody>
                    {medications.map((m) => (
                      <tr key={m.id}><td>{fmtDate(m.medication_date)}</td><td className="font-semibold">{m.medicine_name}</td><td>{m.dosage || '—'}</td><td>{m.frequency || '—'}</td><td>{m.duration || '—'}</td><td className="whitespace-normal text-xs">{m.instructions || '—'}</td><td className="text-right">{m.quantity ?? '—'}</td><td className="text-right">{m.unit_price != null ? inr(m.unit_price, 2) : '—'}</td><td className="text-right font-semibold">{m.amount != null ? inr(m.amount, 2) : '—'}</td><td>{m.invoice_id ? <Link to={`/admin/billing/${m.invoice_id}`} className="font-mono text-xs text-brand-700 hover:underline">{m.invoice_number}</Link> : 'Prescription only'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon={Pill} title="No medicines prescribed" />
            )}
          </Card>
        )}
        {tab === 'billing' && (
          <Card title="Billing history" bodyClass="p-0" actions={<>{isAdmin && <a className="btn-ghost btn-sm" href={fileUrl(`/invoices/outstanding/statement.pdf?patient_id=${p.id}`)} target="_blank" rel="noreferrer"><Printer className="h-4 w-4" /> Statement</a>}<Link to={`/admin/billing/new?patient=${p.id}`} className="btn-primary btn-sm"><FilePlus2 className="h-4 w-4" /> New invoice</Link></>}>
            {invoices.length ? (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Invoice</th><th>Date</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {invoices.map((i) => (
                      <tr key={i.id} className="cursor-pointer" onClick={() => navigate(`/admin/billing/${i.id}`)}>
                        <td className="font-mono text-xs font-semibold text-brand-700">{i.invoice_number}</td>
                        <td>{fmtDate(i.invoice_date)}</td>
                        <td className="text-right">{inr(i.total, 2)}</td>
                        <td className="text-right text-emerald-700">{inr(i.amount_paid, 2)}</td>
                        <td className="text-right font-semibold text-rose-600">{inr(Math.max(0, i.total - i.amount_paid), 2)}</td>
                        <td><StatusBadge status={i.status} /></td>
                        <td onClick={(e) => e.stopPropagation()}><a href={fileUrl(`/invoices/${i.id}/pdf?download=1`)} className="btn-ghost btn-sm"><Download className="h-4 w-4" /></a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon={Receipt} title="No invoices yet" />
            )}
          </Card>
        )}
        {tab === 'payments' && (
          <Card title="Payment history" bodyClass="p-0" actions={<button type="button" className="btn-primary btn-sm" onClick={() => setModal('pay')}><CreditCard className="h-4 w-4" /> Receive payment</button>}>
            {payments.length ? (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Receipt</th><th>Date & time</th><th>Method</th><th>Invoice</th><th className="text-right">Amount</th><th>Status</th><th>Received by</th><th /></tr></thead>
                  <tbody>
                    {payments.map((y) => (
                      <tr key={y.id}>
                        <td className="font-mono text-xs font-semibold">{y.receipt_number}</td>
                        <td>{fmtDateTime(y.paid_at)}</td>
                        <td>{METHODS[y.method]}</td>
                        <td>{y.invoice_number || <Badge tone="sky">Advance</Badge>}</td>
                        <td className="text-right font-semibold">{inr(y.amount, 2)}</td>
                        <td><StatusBadge status={y.status} /></td>
                        <td>{y.received_by_name || '—'}</td>
                        <td><a href={fileUrl(`/payments/${y.id}/receipt.pdf?download=1`)} className="btn-ghost btn-sm" title="Download receipt"><Download className="h-4 w-4" /></a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon={Wallet} title="No payments yet" />
            )}
          </Card>
        )}
      </div>

      <NewAppointmentModal open={modal === 'appt'} onClose={() => setModal(null)} patient={p} onSaved={refresh} />
      <TreatmentModal open={modal === 'treatment'} onClose={() => setModal(null)} patient={p} onSaved={refresh} />
      <TreatmentModal open={!!editTreatment} treatment={editTreatment} onClose={() => setEditTreatment(null)} onSaved={refresh} />
      <PaymentModal open={modal === 'pay'} onClose={() => setModal(null)} patient={p} onSaved={refresh} />
      <AppointmentActionsModal appointment={activeAppt} onClose={() => setActiveAppt(null)} onChanged={refresh} />
      {dialog}
    </div>
  );
}

function ApptTable({ rows, onOpen }) {
  const withTrack = useMemo(
    () =>
      rows.map((a) => {
        const t = todayStr();
        const tracking = a.status === 'visited' ? 'completed' : ['cancelled', 'rescheduled'].includes(a.status) ? a.status : ['not_visited', 'overdue'].includes(a.status) ? 'overdue' : a.appointment_date > t ? 'upcoming' : a.appointment_date === t ? 'due_today' : 'overdue';
        return { ...a, tracking };
      }),
    [rows],
  );
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead><tr><th>Date</th><th>Time</th><th>Treatment</th><th>Dentist</th><th>Status</th><th>Tracking</th><th>Notes</th></tr></thead>
        <tbody>
          {withTrack.map((a) => (
            <tr key={a.id} className="cursor-pointer" onClick={() => onOpen(a)}>
              <td>{fmtDate(a.appointment_date)}</td>
              <td>{fmtTime(a.appointment_time)}</td>
              <td>{a.treatment || '—'} {a.is_follow_up && <Badge tone="orange">Follow-up</Badge>}</td>
              <td>{a.doctor_name}</td>
              <td><StatusBadge status={a.status} /></td>
              <td><TrackingBadge tracking={a.tracking} /></td>
              <td className="max-w-xs truncate text-xs">{a.notes || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Patient history lookup ---------------- */
export function PatientHistory() {
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  useEffect(() => {
    if (p) navigate(`/admin/patients/${p.id}?tab=timeline`);
  }, [p, navigate]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Patient History" subtitle="Find a patient to see their complete chronological history: appointments, treatments, medicines, bills and payments." />
      <Card>
        <PatientPicker value={p} onChange={setP} label="Search patient" required={false} />
        <div className="mt-6 grid gap-3 text-sm text-slate-500 sm:grid-cols-3">
          {[[ClipboardList, 'Treatments & notes'], [NotebookPen, 'Prescriptions'], [Receipt, 'Bills & payments']].map(([I, t]) => (
            <div key={t} className="flex items-center gap-2 rounded-xl bg-slate-50 p-3"><I className="h-4 w-4 text-brand-600" /> {t}</div>
          ))}
        </div>
      </Card>
    </div>
  );
}
