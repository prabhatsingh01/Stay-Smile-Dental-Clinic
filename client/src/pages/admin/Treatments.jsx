import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit3, FileSpreadsheet, Plus, Stethoscope, Trash2 } from 'lucide-react';
import { api, fileUrl, qs } from '../../lib/api.js';
import { announceChange, useApi, useDebounced } from '../../lib/hooks.js';
import { addDays, fmtDate, inr, todayStr } from '../../lib/format.js';
import { TREATMENT_NAMES } from '../../data/content.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Pagination, PatientPicker, SearchBox, Select, StatusBadge, Textarea, useConfirm, useToast } from '../../components/admin/ui.jsx';
import { SlotPicker } from '../../components/admin/modals.jsx';

const MED = { medicine_name: '', dosage: '', frequency: '', duration: '', instructions: '' };
export const PRICED_MED = () => ({ medicine_name: '', duration: '', medication_date: todayStr(), quantity: 1, unit_price: '', dosage: '', frequency: '', instructions: '' });
const lineTotal = (q, p) => Math.round((Number(q) || 0) * (Number(p) || 0) * 100) / 100;

/**
 * Medicine rows. Without `priced` they are prescriptions (dosage, frequency…). With `priced` (billing) each row
 * also has a date, quantity, unit price and a total worked out as you type; the server recalculates it when saving.
 */
export function MedicationRows({ rows, onChange, errors = {}, prefix = 'medications', priced = false }) {
  const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const err = (i, k) => errors[`${prefix}.${i}.${k}`];
  return (
    <div className="space-y-2">
      {rows.map((m, i) =>
        priced ? (
          <div key={i} className="grid gap-2 rounded-xl border border-line bg-brand-50/40 p-3 sm:grid-cols-12">
            <input className={`input sm:col-span-4 ${err(i, 'medicine_name') ? 'input-error' : ''}`} placeholder="Medicine name" value={m.medicine_name} onChange={(e) => set(i, 'medicine_name', e.target.value)} aria-label="Medicine name" />
            <input className="input sm:col-span-2" placeholder="Duration (e.g. 5 days)" value={m.duration || ''} onChange={(e) => set(i, 'duration', e.target.value)} aria-label="Duration" />
            <input type="date" className="input sm:col-span-2" value={m.medication_date || ''} onChange={(e) => set(i, 'medication_date', e.target.value)} aria-label="Date" />
            <input type="number" min="1" step="1" className={`input sm:col-span-1 ${err(i, 'quantity') ? 'input-error' : ''}`} placeholder="Qty" value={m.quantity} onChange={(e) => set(i, 'quantity', e.target.value)} aria-label="Quantity" />
            <input type="number" min="0" step="0.01" className={`input sm:col-span-1 ${err(i, 'unit_price') ? 'input-error' : ''}`} placeholder="Unit ₹" value={m.unit_price} onChange={(e) => set(i, 'unit_price', e.target.value)} aria-label="Unit price" />
            <span className="flex items-center justify-end font-semibold text-ink sm:col-span-1" aria-label="Total">{inr(lineTotal(m.quantity, m.unit_price), 2)}</span>
            <button type="button" className="btn-ghost btn-sm text-danger sm:col-span-1" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove medicine">
              <Trash2 className="h-4 w-4" />
            </button>
            {(err(i, 'unit_price') || err(i, 'medicine_name') || err(i, 'quantity')) && <p className="field-error sm:col-span-12">{err(i, 'medicine_name') || err(i, 'quantity') || err(i, 'unit_price')}</p>}
          </div>
        ) : (
          <div key={i} className="grid gap-2 rounded-xl border border-line bg-brand-50/40 p-3 sm:grid-cols-12">
            <input className={`input sm:col-span-3 ${err(i, 'medicine_name') ? 'input-error' : ''}`} placeholder="Medicine name" value={m.medicine_name} onChange={(e) => set(i, 'medicine_name', e.target.value)} aria-label="Medicine name" />
            <input className="input sm:col-span-2" placeholder="Dosage" value={m.dosage} onChange={(e) => set(i, 'dosage', e.target.value)} aria-label="Dosage" />
            <input className="input sm:col-span-2" placeholder="Frequency" value={m.frequency} onChange={(e) => set(i, 'frequency', e.target.value)} aria-label="Frequency" />
            <input className="input sm:col-span-2" placeholder="Duration" value={m.duration} onChange={(e) => set(i, 'duration', e.target.value)} aria-label="Duration" />
            {'medication_date' in m && <input type="date" className="input sm:col-span-2" value={m.medication_date} onChange={(e) => set(i, 'medication_date', e.target.value)} aria-label="Medication date" />}
            <input className={`input ${'medication_date' in m ? 'sm:col-span-12' : 'sm:col-span-2'}`} placeholder="Instructions" value={m.instructions} onChange={(e) => set(i, 'instructions', e.target.value)} aria-label="Instructions" />
            <button type="button" className="btn-ghost btn-sm text-danger sm:col-span-1" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove medicine">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ),
      )}
      <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...rows, priced ? PRICED_MED() : { ...MED }])}>
        <Plus className="h-4 w-4" /> Add medicine
      </button>
    </div>
  );
}

/** Shows whether a treatment is billed, with a link to its invoice. */
export function BilledCell({ t }) {
  if (t.invoice_id) return <Link to={`/admin/billing/${t.invoice_id}`} className="font-mono text-xs font-semibold text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>{t.invoice_number}</Link>;
  if (t.status === 'planned') return <span className="text-xs text-slate-400">Not billable yet</span>;
  return <Badge tone="amber">Not billed</Badge>;
}

export function TreatmentModal({ open, onClose, onSaved, patient: initialPatient, treatment = null }) {
  const { settings } = useSettings();
  const toast = useToast();
  const blank = () => ({ patient: initialPatient || null, treatment_name: '', tooth_number: '', description: '', treatment_date: todayStr(), estimated_cost: '', status: 'completed', next_visit_date: '', next_visit_time: '', clinical_notes: '', dentist_name: settings.doctors[0], medications: [] });
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const editing = !!treatment;
  useEffect(() => {
    if (open) {
      setF(
        treatment
          ? { ...blank(), ...Object.fromEntries(Object.entries(treatment).map(([k, v]) => [k, v ?? ''])), patient: { id: treatment.patient_id, full_name: treatment.patient_name, patient_code: treatment.patient_code, mobile: treatment.mobile }, medications: [] }
          : blank(),
      );
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      const { patient, ...rest } = f;
      if (editing) {
        const body = Object.fromEntries(['treatment_name', 'tooth_number', 'description', 'treatment_date', 'estimated_cost', 'status', 'clinical_notes', 'dentist_name', 'next_visit_date'].map((k) => [k, rest[k] === '' ? undefined : rest[k]]));
        const r = await api.put(`/treatments/${treatment.id}`, { ...body, estimated_cost: rest.estimated_cost || 0 });
        toast('Treatment updated');
        announceChange();
        onSaved?.(r);
        onClose();
        return;
      }
      if (!patient) {
        setErrors({ patient_id: 'Enter a Patient ID or search for the patient', _: 'Select the patient first.' });
        return;
      }
      const r = await api.post('/treatments', { ...rest, patient_id: patient.id, estimated_cost: rest.estimated_cost || 0, medications: rest.medications.filter((m) => m.medicine_name.trim()) });
      toast(r.followUp ? `Treatment saved to ${patient.patient_code}. Follow-up booked for ${fmtDate(r.followUp.appointment_date)}` : `Treatment saved to ${patient.patient_code}`);
      announceChange();
      onSaved?.(r);
      onClose();
    } catch (e) {
      setErrors({ ...e.fields, _: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit treatment' : 'Record treatment'} size="lg" footer={<><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={save}>{editing ? 'Save changes' : 'Save treatment'}</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <PatientPicker label="Patient ID" value={f.patient} onChange={(p) => setF((x) => ({ ...x, patient: p }))} error={errors.patient_id} disabled={!!initialPatient || editing} />
          {f.patient && (
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs">
              <span><span className="block text-ink-muted">Patient ID</span><b className="font-mono text-brand-700">{f.patient.patient_code}</b></span>
              <span><span className="block text-ink-muted">Patient name</span><b>{f.patient.full_name}</b></span>
              <span><span className="block text-ink-muted">Mobile</span><b>{f.patient.mobile}</b></span>
            </div>
          )}
        </div>
        {editing && treatment.invoice_id && <p className="rounded-lg bg-warn-light px-3 py-2 text-xs text-warn sm:col-span-2">Billed on {treatment.invoice_number}. The cost is fixed on that invoice and cannot be changed here.</p>}
        <Field label="Treatment" required error={errors.treatment_name}>
          <input className={`input ${errors.treatment_name ? 'input-error' : ''}`} list="tr-names" value={f.treatment_name} onChange={set('treatment_name')} placeholder="Choose or type any treatment" />
          <datalist id="tr-names">{TREATMENT_NAMES.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        <Input label="Tooth Number (optional)" value={f.tooth_number} onChange={set('tooth_number')} placeholder="e.g. 36" />
        <Input label="Treatment Date" type="date" value={f.treatment_date} onChange={set('treatment_date')} max={todayStr()} error={errors.treatment_date} />
        <Select label="Status" value={f.status} onChange={set('status')}>
          <option value="completed">Completed</option>
          <option value="in_progress">In Progress</option>
          <option value="planned">Planned</option>
        </Select>
        <Input label="Treatment Cost (₹)" type="number" min="0" value={f.estimated_cost} onChange={set('estimated_cost')} error={errors.estimated_cost} disabled={editing && !!treatment.invoice_id} hint="The charge for this treatment. It is billed once on an invoice; payments are recorded separately." />
        <Select label="Doctor" value={f.dentist_name} onChange={set('dentist_name')}>
          {[...new Set([...settings.doctors, f.dentist_name].filter(Boolean))].map((d) => <option key={d}>{d}</option>)}
        </Select>
        <Textarea label="Description" className="sm:col-span-2" value={f.description} onChange={set('description')} />
        <Textarea label="Clinical Notes" className="sm:col-span-2" value={f.clinical_notes} onChange={set('clinical_notes')} />
        {!editing && <div className="rounded-2xl border border-orange-100 bg-orange-50/50 p-4 sm:col-span-2">
          <p className="text-sm font-semibold text-orange-900">Recommended next visit</p>
          <p className="text-xs text-orange-800/80">Setting a date creates a follow-up appointment and adds reminders automatically.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Input label="Next visit date" type="date" min={addDays(todayStr(), 1)} value={f.next_visit_date} onChange={(e) => setF((x) => ({ ...x, next_visit_date: e.target.value, next_visit_time: '' }))} error={errors.next_visit_date} />
          </div>
          {f.next_visit_date && (
            <div className="mt-3">
              <SlotPicker date={f.next_visit_date} doctor={f.dentist_name} value={f.next_visit_time} onChange={(t) => setF((x) => ({ ...x, next_visit_time: t }))} error={errors.next_visit_time} />
              <p className="mt-1 text-xs text-slate-500">Leave the time empty to use the first free slot.</p>
            </div>
          )}
        </div>}
        {!editing && (
          <div className="sm:col-span-2">
            <p className="label">Prescribed medicines</p>
            <MedicationRows rows={f.medications} onChange={(m) => setF((x) => ({ ...x, medications: m }))} errors={errors} />
            <p className="mt-1 text-xs text-slate-500">Medicine prices are added on the invoice.</p>
          </div>
        )}
        {errors._ && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2">{errors._}</p>}
      </div>
    </Modal>
  );
}

export default function Treatments() {
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ status: '', from: '', to: '', billed: '' });
  const [editing, setEditing] = useState(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const ds = useDebounced(search);
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { data, error, loading, reload } = useApi(`/treatments${qs({ search: ds, ...f, page, limit: 25 })}`);
  useEffect(() => setPage(1), [ds, f]);

  const del = async (t) => {
    if (!(await confirm({ title: 'Delete treatment record?', message: `${t.treatment_name} for ${t.patient_name} on ${fmtDate(t.treatment_date)} will be permanently removed.`, danger: true, confirmLabel: 'Delete' }))) return;
    try {
      await api.del(`/treatments/${t.id}`);
    } catch (e) {
      toast(e.message, 'error');
      return;
    }
    toast('Treatment deleted');
    reload(true);
  };

  return (
    <div>
      <PageHeader
        title="Treatments"
        subtitle="Enter or search a Patient ID to add a treatment to that patient's history"
        actions={
          <>
            {isAdmin && <a className="btn-secondary btn-sm" href={fileUrl(`/reports/treatments${qs({ format: 'xlsx', from: f.from || '2000-01-01', to: f.to })}`)}><FileSpreadsheet className="h-4 w-4" /> Export</a>}
            <button type="button" className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Record treatment</button>
          </>
        }
      />
      <div className="admin-card">
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-6">
          <SearchBox value={search} onChange={setSearch} placeholder="Patient ID, patient name, mobile or treatment" className="md:col-span-2" />
          <select className="input" value={f.billed} onChange={(e) => setF({ ...f, billed: e.target.value })} aria-label="Billing">
            <option value="">Billed and not billed</option>
            <option value="0">Not billed yet</option>
            <option value="1">Billed</option>
          </select>
          <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status">
            <option value="">All statuses</option>
            <option value="completed">Completed</option>
            <option value="in_progress">In progress</option>
            <option value="planned">Planned</option>
          </select>
          <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" />
          <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? (
          <Loading />
        ) : !data?.rows.length ? (
          <Empty icon={Stethoscope} title="No treatments found" />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Date</th><th>Patient</th><th>Treatment</th><th>Tooth</th><th>Status</th><th className="text-right">Treatment cost</th><th>Invoice</th><th>Next visit</th><th>Doctor</th><th /></tr></thead>
              <tbody>
                {data.rows.map((t) => (
                  <tr key={t.id}>
                    <td>{fmtDate(t.treatment_date)}</td>
                    <td><Link to={`/admin/patients/${t.patient_id}?tab=treatments`} className="font-semibold hover:text-brand-700">{t.patient_name}</Link><span className="block font-mono text-xs text-brand-700">{t.patient_code}</span></td>
                    <td className="font-semibold">{t.treatment_name}<span className="block max-w-xs truncate text-xs font-normal text-slate-500">{t.description}</span></td>
                    <td>{t.tooth_number || '—'}</td>
                    <td><StatusBadge status={t.status} /></td>
                    <td className="text-right">{inr(t.estimated_cost)}</td>
                    <td><BilledCell t={t} /></td>
                    <td>{fmtDate(t.next_visit_date)}</td>
                    <td>{t.dentist_name || '—'}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(t)} aria-label="Edit treatment" title="Edit"><Edit3 className="h-4 w-4" /></button>
                        {isAdmin && !t.invoice_id && <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => del(t)} aria-label="Delete" title="Delete"><Trash2 className="h-4 w-4" /></button>}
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
      <TreatmentModal open={open} onClose={() => setOpen(false)} onSaved={() => reload(true)} />
      <TreatmentModal open={!!editing} treatment={editing} onClose={() => setEditing(null)} onSaved={() => reload(true)} />
      {dialog}
    </div>
  );
}

export { Card };
