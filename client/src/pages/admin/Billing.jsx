import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Ban, Mail, CreditCard, Download, Edit3, FilePlus2, FileSpreadsheet, FileText, Plus, Printer, Receipt, Trash2, Wallet } from 'lucide-react';
import { api, fileUrl, qs } from '../../lib/api.js';
import { announceChange, useApi, useDebounced } from '../../lib/hooks.js';
import { METHODS, addDays, fmtDate, fmtDateTime, inr, todayStr } from '../../lib/format.js';
import { TREATMENT_NAMES } from '../../data/content.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, Card, Empty, ErrorBox, Input, Loading, Modal, PageHeader, Pagination, PatientPicker, SearchBox, Select, StatCard, StatusBadge, Textarea, downloadFile, useToast } from '../../components/admin/ui.jsx';
import { PaymentModal } from '../../components/admin/modals.jsx';
import { MedicationRows } from './Treatments.jsx';

/* ---------------- Invoice list ---------------- */
export function InvoicesList() {
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ status: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApi(`/invoices${qs({ search: ds, ...f, page, limit: 25 })}`);
  useEffect(() => setPage(1), [ds, f]);
  return (
    <div>
      <PageHeader title="Billing & Invoices" subtitle="Create, print and track treatment bills" actions={<Link to="/admin/billing/new" className="btn-primary btn-sm"><FilePlus2 className="h-4 w-4" /> Create New Bill</Link>} />
      <div className="admin-card">
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-5">
          <SearchBox value={search} onChange={setSearch} placeholder="Invoice no., patient, Patient ID or mobile" className="md:col-span-2" />
          <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status">
            <option value="">All statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partially paid</option>
            <option value="paid">Paid</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" />
          <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? (
          <Loading />
        ) : !data?.rows.length ? (
          <Empty icon={FileText} title="No invoices found" action={<Link to="/admin/billing/new" className="btn-primary btn-sm">Create New Bill</Link>} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Invoice</th><th>Date</th><th>Patient</th><th>Mobile</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Due</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {data.rows.map((i) => (
                  <tr key={i.id} className="cursor-pointer" onClick={() => navigate(`/admin/billing/${i.id}`)}>
                    <td className="font-mono text-xs font-semibold text-brand-700">{i.invoice_number}</td>
                    <td>{fmtDate(i.invoice_date)}</td>
                    <td><span className="font-semibold text-ink">{i.patient_name}</span><span className="block font-mono text-xs text-slate-400">{i.patient_code}</span></td>
                    <td>{i.mobile}</td>
                    <td className="text-right">{inr(i.total, 2)}</td>
                    <td className="text-right text-emerald-700">{inr(i.amount_paid, 2)}</td>
                    <td className={`text-right font-semibold ${i.balance > 0 && i.status !== 'cancelled' ? 'text-rose-600' : 'text-slate-400'}`}>{inr(Math.max(0, i.balance), 2)}</td>
                    <td>{fmtDate(i.due_date)}</td>
                    <td><StatusBadge status={i.status} /></td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <a href={fileUrl(`/invoices/${i.id}/pdf?download=1`)} className="btn-ghost btn-sm" title="Download PDF"><Download className="h-4 w-4" /></a>
                      <a href={fileUrl(`/invoices/${i.id}/pdf`)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" title="Print / reprint"><Printer className="h-4 w-4" /></a>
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

/* ---------------- Create / edit invoice ---------------- */
const ITEM = () => ({ treatment_id: null, treatment_name: '', tooth_number: '', description: '', treatment_date: todayStr(), quantity: 1, rate: '', discount: 0 });
const EXPENSE = () => ({ expense_name: '', description: '', expense_date: todayStr(), quantity: 1, unit_price: '' });
const EXPENSE_NAMES = ['Dental Lab Charges', 'Crown Fabrication Charges', 'X-ray Charges', 'External Laboratory Charges', 'Other Miscellaneous Expenses'];
const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(v * 100) / 100;
function SumRow({ label, value, cls = '' }) {
  return (
    <div className="flex justify-between gap-3"><dt className="text-slate-500">{label}</dt><dd className={`font-semibold ${cls}`}>{value}</dd></div>
  );
}
const newRef = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function InvoiceForm() {
  const { id } = useParams();
  const editing = !!id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { settings } = useSettings();
  const [patient, setPatient] = useState(null);
  const [h, setH] = useState({ invoice_date: todayStr(), dentist_name: settings.doctors[0], treatment_date: todayStr(), due_date: addDays(todayStr(), 7), additional_charges: 0, notes: '' });
  const [items, setItems] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [meds, setMeds] = useState([]);
  const [unbilled, setUnbilled] = useState({ loading: false, rows: [] });
  const [pay, setPay] = useState({ amount: '', method: 'cash', reference: '' });
  const [applyAdvance, setApplyAdvance] = useState(true);
  const [prevPaid, setPrevPaid] = useState(0);
  const [advance, setAdvance] = useState(0);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(!editing);
  // One token per bill: if the request is sent twice (double click, slow network) the server returns the first invoice.
  const [clientRef] = useState(newRef);

  useEffect(() => {
    if (editing) {
      api.get(`/invoices/${id}`).then((inv) => {
        setPatient({ id: inv.patient_id, full_name: inv.patient_name, patient_code: inv.patient_code, mobile: inv.mobile });
        setH({ invoice_date: inv.invoice_date, dentist_name: inv.dentist_name || '', treatment_date: inv.treatment_date || '', due_date: inv.due_date || '', additional_charges: inv.additional_charges, notes: inv.notes || '' });
        setItems(inv.items.map((i) => ({ treatment_id: i.treatment_id || null, treatment_name: i.treatment_name, quantity: i.quantity, rate: i.rate, discount: i.discount, treatment_date: i.treatment_date || '', tooth_number: i.tooth_number || '', description: i.description || '' })));
        setExpenses(inv.expenses.map((e) => ({ expense_name: e.expense_name, description: e.description || '', expense_date: e.expense_date || '', quantity: e.quantity, unit_price: e.unit_price })));
        setMeds(inv.medications.map((m) => ({ medicine_name: m.medicine_name, duration: m.duration || '', medication_date: m.medication_date || '', quantity: m.quantity ?? 1, unit_price: m.unit_price ?? '', dosage: m.dosage || '', frequency: m.frequency || '', instructions: m.instructions || '' })));
        setPrevPaid(inv.amount_paid);
        setReady(true);
      });
    } else if (params.get('patient')) {
      api.get(`/patients/${params.get('patient')}`).then(({ patient: p }) => setPatient(p));
    }
  }, [editing, id, params]);

  // Treatments of this patient that are completed or in progress and not yet on any invoice.
  useEffect(() => {
    if (!patient) return setUnbilled({ loading: false, rows: [] });
    let live = true;
    setUnbilled((u) => ({ ...u, loading: true }));
    api
      .get(`/treatments/unbilled?patient_id=${patient.id}`)
      .then((d) => live && setUnbilled({ loading: false, rows: d.rows }))
      .catch(() => live && setUnbilled({ loading: false, rows: [] }));
    return () => {
      live = false;
    };
  }, [patient]);

  // A new bill for another patient must not keep the previous patient's treatments.
  const choosePatient = (p) => {
    setPatient(p);
    if (!editing) setItems((list) => list.filter((i) => !i.treatment_id));
  };

  // Unapplied advance payments for the chosen patient.
  useEffect(() => {
    if (!patient || editing) return setAdvance(0);
    api.get(`/payments?patient_id=${patient.id}&status=success&limit=200`).then((d) => setAdvance(r2(d.rows.filter((p) => !p.invoice_id).reduce((s, p) => s + p.amount, 0)))).catch(() => setAdvance(0));
  }, [patient, editing]);

  const calc = useMemo(() => {
    const rows = items.map((i) => ({ gross: r2(n(i.quantity || 1) * n(i.rate)), discount: n(i.discount) }));
    const subtotal = r2(rows.reduce((s, x) => s + x.gross, 0));
    const discount = r2(rows.reduce((s, x) => s + x.discount, 0));
    const expenseTotal = r2(expenses.reduce((s, e) => s + r2(n(e.quantity) * n(e.unit_price)), 0));
    const medicineTotal = r2(meds.reduce((s, m) => s + r2(n(m.quantity) * n(m.unit_price)), 0));
    const total = r2(subtotal - discount + expenseTotal + medicineTotal + n(h.additional_charges));
    const adv = !editing && applyAdvance ? Math.min(advance, total) : 0;
    const prev = editing ? prevPaid : adv;
    const current = n(pay.amount);
    return { rows, subtotal, discount, expenseTotal, medicineTotal, total, prev, current, remaining: r2(total - prev - current) };
  }, [items, expenses, meds, h.additional_charges, pay.amount, applyAdvance, advance, editing, prevPaid]);

  const setItem = (i, k, v) => setItems((list) => list.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setExpense = (i, k, v) => setExpenses((list) => list.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const selectedIds = new Set(items.map((i) => i.treatment_id).filter(Boolean));
  const toggleTreatment = (t) =>
    setItems((list) =>
      selectedIds.has(t.id)
        ? list.filter((i) => i.treatment_id !== t.id)
        : [...list, { treatment_id: t.id, treatment_name: t.treatment_name, tooth_number: t.tooth_number || '', description: t.description || '', treatment_date: t.treatment_date || '', quantity: 1, rate: t.estimated_cost, discount: 0 }],
    );
  // Unbilled treatments plus (when editing) the ones already on this invoice.
  const billable = [...items.filter((i) => i.treatment_id && !unbilled.rows.some((u) => u.id === i.treatment_id)).map((i) => ({ id: i.treatment_id, treatment_name: i.treatment_name, tooth_number: i.tooth_number, treatment_date: i.treatment_date, estimated_cost: i.rate, status: 'on this invoice' })), ...unbilled.rows];

  async function save() {
    if (!patient) {
      setErrors({ patient_id: 'Enter a Patient ID or search for the patient', _: 'Select the patient first.' });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const body = {
        patient_id: patient.id,
        ...h,
        additional_charges: n(h.additional_charges),
        items: items.map((i) => ({ ...i, treatment_id: i.treatment_id || undefined, quantity: n(i.quantity) || 1, rate: n(i.rate), discount: n(i.discount) })),
        expenses: expenses.filter((e) => e.expense_name.trim() || n(e.unit_price)).map((e) => ({ ...e, quantity: n(e.quantity) || 1, unit_price: e.unit_price === '' ? '' : n(e.unit_price) })),
        medications: meds.filter((m) => m.medicine_name.trim() || n(m.unit_price)).map((m) => ({ ...m, quantity: n(m.quantity) || 1 })),
        ...(editing ? {} : { client_ref: clientRef, apply_advance: applyAdvance && advance > 0, payment: n(pay.amount) > 0 ? { amount: n(pay.amount), method: pay.method, reference: pay.reference } : null }),
      };
      const inv = editing ? await api.put(`/invoices/${id}`, body) : await api.post('/invoices', body);
      toast(editing ? 'Invoice updated' : inv.duplicate ? `Invoice ${inv.invoice_number} was already created` : `Invoice ${inv.invoice_number} created`);
      announceChange();
      navigate(`/admin/billing/${inv.id}`);
    } catch (e) {
      setErrors({ ...e.fields, _: e.message });
    } finally {
      setSaving(false);
    }
  }

  if (!ready) return <Loading />;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={editing ? 'Edit invoice' : 'Create New Bill'} subtitle={editing ? 'Invoice number stays the same. Totals are recalculated by the server.' : 'Enter the Patient ID to load treatments that are ready to bill. The invoice number is generated when you save.'} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Bill details">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="md:col-span-3">
                <PatientPicker label="Patient ID" value={patient} onChange={choosePatient} error={errors.patient_id} disabled={editing && prevPaid > 0} />
              </div>
              <Input label="Patient Name" value={patient?.full_name || ''} disabled />
              <Input label="Mobile Number" value={patient?.mobile || ''} disabled />
              <Input label="Patient ID" value={patient?.patient_code || ''} disabled />
              <Input label="Invoice Date" type="date" value={h.invoice_date} onChange={(e) => setH({ ...h, invoice_date: e.target.value })} />
              <Input label="Treatment Date" type="date" value={h.treatment_date} onChange={(e) => setH({ ...h, treatment_date: e.target.value })} />
              <Input label="Payment Due Date" type="date" value={h.due_date} onChange={(e) => setH({ ...h, due_date: e.target.value })} error={errors.due_date} />
              <Select label="Doctor" value={h.dentist_name} onChange={(e) => setH({ ...h, dentist_name: e.target.value })}>
                {[...new Set([...settings.doctors, h.dentist_name].filter(Boolean))].map((d) => <option key={d}>{d}</option>)}
              </Select>
            </div>
          </Card>

          <Card title="Treatment charges" actions={<button type="button" className="btn-secondary btn-sm" onClick={() => setItems([...items, ITEM()])}><Plus className="h-4 w-4" /> Add other treatment</button>}>
            {errors.items && <p className="field-error mb-2">{errors.items}</p>}
            {patient && (
              <div className="mb-4 rounded-xl border border-line">
                <p className="border-b border-line bg-brand-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-brand-800">Treatments ready to bill for {patient.patient_code}</p>
                {unbilled.loading ? (
                  <p className="px-3 py-3 text-sm text-slate-500">Loading treatments…</p>
                ) : billable.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-slate-500">No unbilled treatments. Record completed treatments in the patient&apos;s history, or add a treatment line below.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {billable.map((t) => (
                      <li key={t.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-brand-50/50">
                          <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={selectedIds.has(t.id)} onChange={() => toggleTreatment(t)} />
                          <span className="min-w-0 flex-1">
                            <b className="font-semibold">{t.treatment_name}</b>
                            <span className="block text-xs text-slate-500">{[t.tooth_number && `Tooth ${t.tooth_number}`, fmtDate(t.treatment_date), t.dentist_name, t.status === 'in_progress' ? 'In progress' : t.status === 'on this invoice' ? 'On this invoice' : 'Completed'].filter(Boolean).join(' · ')}</span>
                          </span>
                          <span className="font-semibold">{inr(t.estimated_cost, 2)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <datalist id="inv-tr">{TREATMENT_NAMES.map((t) => <option key={t} value={t} />)}</datalist>
            {items.length === 0 && <p className="text-sm text-slate-500">No treatment charges on this bill yet.</p>}
            <div className="space-y-3">
              {items.map((it, i) =>
                it.treatment_id ? (
                  <div key={`t${it.treatment_id}`} className="grid items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3 md:grid-cols-12">
                    <span className="md:col-span-6">
                      <b className="font-semibold">{it.treatment_name}</b> <Badge tone="teal">From history</Badge>
                      <span className="block text-xs text-slate-500">{[it.tooth_number && `Tooth ${it.tooth_number}`, fmtDate(it.treatment_date)].filter(Boolean).join(' · ')} · Charge {inr(it.rate, 2)}</span>
                    </span>
                    <input type="number" min="0" className="input md:col-span-2" placeholder="Discount ₹" value={it.discount} onChange={(e) => setItem(i, 'discount', e.target.value)} aria-label="Discount" title="Discount" />
                    <div className="flex items-center justify-between gap-2 md:col-span-4">
                      <span className="font-bold">{inr(r2(calc.rows[i].gross - calc.rows[i].discount), 2)}</span>
                      <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove treatment"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                ) : (
                  <div key={i} className="rounded-xl border border-line bg-slate-50/50 p-3">
                    <div className="grid gap-2 md:grid-cols-12">
                      <input className={`input md:col-span-4 ${errors[`items.${i}.treatment_name`] ? 'input-error' : ''}`} list="inv-tr" placeholder="Treatment name" value={it.treatment_name} onChange={(e) => setItem(i, 'treatment_name', e.target.value)} aria-label="Treatment name" />
                      <input className="input md:col-span-2" placeholder="Tooth no." value={it.tooth_number} onChange={(e) => setItem(i, 'tooth_number', e.target.value)} aria-label="Tooth number" />
                      <input type="date" className="input md:col-span-3" value={it.treatment_date} onChange={(e) => setItem(i, 'treatment_date', e.target.value)} aria-label="Treatment date" />
                      <input type="number" min="1" step="1" className="input md:col-span-1" value={it.quantity} onChange={(e) => setItem(i, 'quantity', e.target.value)} aria-label="Quantity" title="Quantity" />
                      <input type="number" min="0" className={`input md:col-span-2 ${errors[`items.${i}.rate`] ? 'input-error' : ''}`} placeholder="Rate ₹" value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} aria-label="Rate" />
                      <input className="input md:col-span-7" placeholder="Treatment description" value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} aria-label="Description" />
                      <input type="number" min="0" className="input md:col-span-2" placeholder="Discount ₹" value={it.discount} onChange={(e) => setItem(i, 'discount', e.target.value)} aria-label="Discount" title="Discount" />
                      <div className="flex items-center justify-between gap-2 md:col-span-3">
                        <span className="font-bold">{inr(r2(calc.rows[i].gross - calc.rows[i].discount), 2)}</span>
                        <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove treatment"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </div>
                  </div>
                ),
              )}
            </div>
          </Card>

          <Card title="Other / additional expenses" actions={<button type="button" className="btn-secondary btn-sm" onClick={() => setExpenses([...expenses, EXPENSE()])}><Plus className="h-4 w-4" /> Add expense</button>}>
            <p className="mb-3 text-xs text-slate-500">Laboratory work, crown fabrication, X-rays and similar costs. They are added to the bill total but kept separate from treatment charges (clinic revenue).</p>
            <datalist id="inv-exp">{EXPENSE_NAMES.map((t) => <option key={t} value={t} />)}</datalist>
            {expenses.length === 0 && <p className="text-sm text-slate-500">No other expenses on this bill.</p>}
            <div className="space-y-2">
              {expenses.map((e, i) => (
                <div key={i} className="grid gap-2 rounded-xl border border-line bg-slate-50/50 p-3 md:grid-cols-12">
                  <input className={`input md:col-span-4 ${errors[`expenses.${i}.expense_name`] ? 'input-error' : ''}`} list="inv-exp" placeholder="Expense name" value={e.expense_name} onChange={(ev) => setExpense(i, 'expense_name', ev.target.value)} aria-label="Expense name" />
                  <input type="date" className="input md:col-span-3" value={e.expense_date} onChange={(ev) => setExpense(i, 'expense_date', ev.target.value)} aria-label="Expense date" />
                  <input type="number" min="1" step="1" className={`input md:col-span-1 ${errors[`expenses.${i}.quantity`] ? 'input-error' : ''}`} value={e.quantity} onChange={(ev) => setExpense(i, 'quantity', ev.target.value)} aria-label="Quantity" title="Quantity" />
                  <input type="number" min="0" step="0.01" className={`input md:col-span-2 ${errors[`expenses.${i}.unit_price`] ? 'input-error' : ''}`} placeholder="Unit price ₹" value={e.unit_price} onChange={(ev) => setExpense(i, 'unit_price', ev.target.value)} aria-label="Unit price" />
                  <div className="flex items-center justify-between gap-2 md:col-span-2">
                    <span className="font-bold">{inr(r2(n(e.quantity) * n(e.unit_price)), 2)}</span>
                    <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => setExpenses(expenses.filter((_, j) => j !== i))} aria-label="Remove expense"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <input className="input md:col-span-12" placeholder="Description (optional)" value={e.description} onChange={(ev) => setExpense(i, 'description', ev.target.value)} aria-label="Expense description" />
                  {(errors[`expenses.${i}.expense_name`] || errors[`expenses.${i}.unit_price`]) && <p className="field-error md:col-span-12">{errors[`expenses.${i}.expense_name`] || errors[`expenses.${i}.unit_price`]}</p>}
                </div>
              ))}
            </div>
          </Card>

          <Card title="Medication charges">
            <MedicationRows priced rows={meds} onChange={setMeds} errors={errors} />
          </Card>
          <Card title="Notes">
            <Textarea value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} placeholder="Shown on the printed invoice" />
          </Card>
        </div>
        <div className="space-y-6 xl:sticky xl:top-20 xl:self-start">
          <Card title="Bill summary">
            <dl className="space-y-2 text-sm">
              <SumRow label="Treatment charges" value={inr(calc.subtotal, 2)} />
              <SumRow label="Other / lab expenses" value={inr(calc.expenseTotal, 2)} />
              <SumRow label="Medication charges" value={inr(calc.medicineTotal, 2)} />
              <SumRow label="Discounts" value={`− ${inr(calc.discount, 2)}`} cls="text-success" />
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">Additional charges</dt><dd><input type="number" min="0" className="input w-28 py-1.5 text-right" value={h.additional_charges} onChange={(e) => setH({ ...h, additional_charges: e.target.value })} aria-label="Additional charges" /></dd></div>
              <div className="flex justify-between border-t border-line pt-2 text-base"><dt className="font-semibold">Total amount</dt><dd className="font-extrabold text-brand-700">{inr(calc.total, 2)}</dd></div>
              <SumRow label="Previously paid" value={inr(calc.prev, 2)} />
              {!editing && <SumRow label="Current payment" value={inr(calc.current, 2)} />}
              <div className="flex justify-between rounded-lg bg-danger-light px-3 py-2 text-base"><dt className="font-semibold text-danger">Outstanding balance</dt><dd className="font-extrabold text-danger">{inr(Math.max(0, calc.remaining), 2)}</dd></div>
            </dl>
            <p className="mt-2 text-[11px] text-slate-400">Totals are recalculated by the server when you save.</p>
            {!editing && advance > 0 && (
              <label className="mt-3 flex items-start gap-2 rounded-lg bg-brand-50 p-3 text-sm text-brand-900">
                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={applyAdvance} onChange={(e) => setApplyAdvance(e.target.checked)} />
                <span>Apply this patient&apos;s advance payments ({inr(advance, 2)}) to the bill</span>
              </label>
            )}
          </Card>
          {!editing && (
            <Card title="Receive payment now (optional)">
              <div className="space-y-3">
                <Input label="Amount (₹)" type="number" min="0" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} error={errors['payment.amount']} hint="Partial payments are fine" />
                <Select label="Payment method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                  {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                <Input label="Reference / UTR" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
              </div>
            </Card>
          )}
          {errors._ && <p className="rounded-lg bg-danger-light px-4 py-3 text-sm text-danger" role="alert">{errors._}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" onClick={() => navigate(-1)}>Cancel</button>
            <button type="button" className="btn-primary flex-1" disabled={saving} onClick={save}><Receipt className="h-4 w-4" /> {saving ? 'Saving…' : editing ? 'Save invoice' : 'Generate invoice'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Invoice view ---------------- */
export function InvoiceView() {
  const { id } = useParams();
  const { data: inv, error, loading, reload } = useApi(`/invoices/${id}`);
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [pay, setPay] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState(false);
  const [sending, setSending] = useState(false);
  const [mailResult, setMailResult] = useState(null);

  if (loading && !inv) return <Loading />;
  const sendEmail = async () => {
    setSending(true);
    setMailResult(null);
    try {
      const r = await api.post(`/invoices/${inv.id}/email`, {});
      setMailResult({ ok: true, text: `Invoice sent to ${r.to}.` });
      toast(`Invoice emailed to ${r.to}`);
    } catch (e) {
      setMailResult({ ok: false, text: e.message, noEmail: e.data?.noEmail });
      toast('The invoice email was not sent', 'error');
    } finally {
      setSending(false);
      reload(true);
    }
  };
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const doCancel = async () => {
    setBusy(true);
    try {
      await api.post(`/invoices/${inv.id}/cancel`, { reason });
      toast('Invoice cancelled');
      setCancel(false);
      reload(true);
      announceChange();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={`Invoice ${inv.invoice_number}`}
        subtitle={<span>{inv.patient_name} · <Link className="font-mono text-brand-700" to={`/admin/patients/${inv.patient_id}?tab=billing`}>{inv.patient_code}</Link></span>}
        actions={
          <>
            {inv.status !== 'cancelled' && inv.balance > 0 && <button type="button" className="btn-primary btn-sm" onClick={() => setPay(true)}><CreditCard className="h-4 w-4" /> Receive Payment</button>}
            {inv.status !== 'cancelled' && <button type="button" className="btn-secondary btn-sm" onClick={() => { setMailResult(null); setMail(true); }}><Mail className="h-4 w-4" /> {inv.emailed_at ? 'Resend via Email' : 'Send Invoice via Email'}</button>}
            <a href={fileUrl(`/invoices/${inv.id}/pdf?download=1`)} className="btn-secondary btn-sm"><Download className="h-4 w-4" /> Download PDF</a>
            <a href={fileUrl(`/invoices/${inv.id}/pdf`)} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><Printer className="h-4 w-4" /> Print</a>
            {inv.status !== 'cancelled' && <Link to={`/admin/billing/${inv.id}/edit`} className="btn-secondary btn-sm"><Edit3 className="h-4 w-4" /> Edit</Link>}
            {isAdmin && inv.status !== 'cancelled' && <button type="button" className="btn-ghost btn-sm text-rose-600" onClick={() => setCancel(true)}><Ban className="h-4 w-4" /> Cancel</button>}
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total invoice amount" value={inr(inv.total, 2)} icon={FileText} />
        <StatCard label="Amount received" value={inr(inv.amount_paid, 2)} icon={Wallet} tone="green" />
        <StatCard label="Remaining balance" value={inr(Math.max(0, inv.balance), 2)} icon={Receipt} tone="red" />
        <div className="admin-card flex flex-col justify-center gap-1 p-4"><span className="text-xs text-slate-500">Status</span><StatusBadge status={inv.status} /><span className="text-xs text-slate-400">Due {fmtDate(inv.due_date)}</span>{inv.emailed_at && <span className="text-xs text-success">Emailed {fmtDateTime(inv.emailed_at)}</span>}</div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
      <Card title="Treatment charges" bodyClass="p-0">
        {inv.items.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No treatment charges.</p> : <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>#</th><th>Treatment</th><th>Tooth</th><th>Date</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Discount</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {inv.items.map((it, i) => (
                <tr key={it.id}><td>{i + 1}</td><td className="whitespace-normal"><b>{it.treatment_name}</b>{it.treatment_id && <Badge tone="teal" className="ml-1.5">From history</Badge>}{it.description && <span className="block text-xs text-slate-500">{it.description}</span>}</td><td>{it.tooth_number || '—'}</td><td>{fmtDate(it.treatment_date)}</td><td className="text-right">{it.quantity}</td><td className="text-right">{inr(it.rate, 2)}</td><td className="text-right">{inr(it.discount, 2)}</td><td className="text-right font-semibold">{inr(it.amount, 2)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>}
      </Card>
      {inv.expenses.length > 0 && (
        <Card title="Other / additional expenses" bodyClass="p-0">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Expense</th><th>Description</th><th>Date</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th className="text-right">Total</th></tr></thead>
              <tbody>{inv.expenses.map((e) => <tr key={e.id}><td className="font-semibold">{e.expense_name}</td><td className="whitespace-normal text-xs">{e.description || '—'}</td><td>{fmtDate(e.expense_date)}</td><td className="text-right">{e.quantity}</td><td className="text-right">{inr(e.unit_price, 2)}</td><td className="text-right font-semibold">{inr(e.amount, 2)}</td></tr>)}</tbody>
            </table>
          </div>
        </Card>
      )}
      {inv.medications.length > 0 && (
        <Card title="Medication charges" bodyClass="p-0">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Medicine</th><th>Duration</th><th>Date</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th className="text-right">Total</th></tr></thead>
              <tbody>{inv.medications.map((m) => <tr key={m.id}><td className="font-semibold">{m.medicine_name}{m.dosage && <span className="block text-xs font-normal text-slate-500">{[m.dosage, m.frequency].filter(Boolean).join(' · ')}</span>}</td><td>{m.duration || '—'}</td><td>{fmtDate(m.medication_date)}</td><td className="text-right">{m.quantity ?? 1}</td><td className="text-right">{inr(m.unit_price, 2)}</td><td className="text-right font-semibold">{inr(m.amount, 2)}</td></tr>)}</tbody>
            </table>
          </div>
        </Card>
      )}
      </div>
      <div className="space-y-6">
        <Card title="Invoice summary">
          <dl className="space-y-2 text-sm">
            <SumRow label="Treatment charges" value={inr(inv.subtotal, 2)} />
            <SumRow label="Other / lab expenses" value={inr(inv.expense_total, 2)} />
            <SumRow label="Medication charges" value={inr(inv.medicine_total, 2)} />
            <SumRow label="Discounts" value={`− ${inr(inv.discount_total, 2)}`} cls="text-success" />
            <SumRow label="Additional charges" value={inr(inv.additional_charges, 2)} />
            <div className="flex justify-between border-t border-line pt-2 text-base"><dt className="font-semibold">Total amount</dt><dd className="font-extrabold text-brand-700">{inr(inv.total, 2)}</dd></div>
            <SumRow label="Amount received" value={inr(inv.amount_paid, 2)} cls="text-success" />
            <div className="flex justify-between rounded-lg bg-danger-light px-3 py-2"><dt className="font-semibold text-danger">Outstanding balance</dt><dd className="font-extrabold text-danger">{inr(Math.max(0, inv.balance), 2)}</dd></div>
          </dl>
        </Card>
        <Card title="Email history" bodyClass="p-0">
          {inv.emails.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">Not emailed yet.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {inv.emails.map((e) => (
                <li key={e.id} className="px-5 py-2.5">
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{e.to_email}</span><StatusBadge status={e.status === 'sent' ? 'email_sent' : 'email_failed'} /></div>
                  <p className="text-xs text-slate-500">{fmtDateTime(e.created_at)}{e.sent_by_name && ` · ${e.sent_by_name}`}</p>
                  {e.error && <p className="text-xs text-danger">{e.error}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      </div>
      <Card title="Payments on this invoice" className="mt-6" bodyClass="p-0">
        {inv.payments.length === 0 ? (
          <Empty icon={Wallet} title="No payments yet" />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Receipt</th><th>Date & time</th><th>Method</th><th className="text-right">Amount</th><th>Status</th><th>Received by</th><th /></tr></thead>
              <tbody>
                {inv.payments.map((p) => (
                  <tr key={p.id}><td className="font-mono text-xs">{p.receipt_number}</td><td>{fmtDateTime(p.paid_at)}</td><td>{METHODS[p.method]}</td><td className="text-right font-semibold">{inr(p.amount, 2)}</td><td><StatusBadge status={p.status} /></td><td>{p.received_by_name || '—'}</td>
                    <td><a href={fileUrl(`/payments/${p.id}/receipt.pdf?download=1`)} className="btn-ghost btn-sm" title="Download receipt"><Download className="h-4 w-4" /></a></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {inv.notes && <Card title="Notes" className="mt-6"><p className="whitespace-pre-line text-sm text-slate-600">{inv.notes}</p></Card>}
      <PaymentModal open={pay} onClose={() => setPay(false)} patient={{ id: inv.patient_id, full_name: inv.patient_name, patient_code: inv.patient_code, mobile: inv.mobile }} invoice={inv} onSaved={() => reload(true)} />
      <Modal
        open={mail}
        onClose={() => setMail(false)}
        title={inv.emailed_at ? 'Resend invoice by email' : 'Send invoice by email'}
        size="sm"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setMail(false)}>Close</button>
            {inv.patient_email && <button type="button" className="btn-primary" disabled={sending} onClick={sendEmail}><Mail className="h-4 w-4" /> {sending ? 'Sending…' : mailResult && !mailResult.ok ? 'Try again' : inv.emailed_at ? 'Resend' : 'Send'}</button>}
          </>
        }
      >
        {inv.patient_email ? (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">The invoice PDF ({inv.invoice_number}) will be attached and sent to the patient&apos;s registered email address:</p>
            <p className="rounded-lg bg-brand-50 px-3 py-2 font-semibold text-brand-800">{inv.patient_email}</p>
            <p className="text-xs text-slate-500">To use a different address, update the email in the patient&apos;s record first.</p>
          </div>
        ) : (
          <div className="rounded-lg bg-warn-light px-3 py-3 text-sm text-ink">
            <p className="font-semibold text-warn">No email address on file</p>
            <p className="mt-1">{inv.patient_name} has no registered email address. <Link to={`/admin/patients/${inv.patient_id}/edit`} className="font-semibold text-brand-700 underline">Add one to the patient record</Link>, then send the invoice.</p>
          </div>
        )}
        {mailResult && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${mailResult.ok ? 'bg-success-light text-success' : 'bg-danger-light text-danger'}`} role="status">{mailResult.text}</p>}
      </Modal>
      <Modal open={cancel} onClose={() => setCancel(false)} title="Cancel invoice" size="sm" footer={<button type="button" className="btn-danger" disabled={busy || reason.trim().length < 3} onClick={doCancel}>Cancel invoice</button>}>
        <p className="mb-3 text-sm text-slate-600">Only invoices without successful payments can be cancelled. Refund or reverse payments first.</p>
        <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  );
}

/* ---------------- Outstanding ---------------- */
export function Outstanding() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const [pay, setPay] = useState(null);
  const { data, error, loading, reload } = useApi(`/invoices${qs({ outstanding: 1, search: ds, page, limit: 25 })}`);
  useEffect(() => setPage(1), [ds]);
  const t = todayStr();
  return (
    <div>
      <PageHeader
        title="Outstanding Payments"
        subtitle={data ? `${data.total} invoices · ${inr(data.totalBalance, 2)} pending` : 'Patients with pending balances'}
        actions={
          <>
            <a href={fileUrl('/invoices/outstanding/statement.pdf')} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><Printer className="h-4 w-4" /> Print Outstanding Statement</a>
            <button type="button" className="btn-secondary btn-sm" onClick={() => downloadFile(fileUrl('/reports/outstanding?format=xlsx'))}><FileSpreadsheet className="h-4 w-4" /> Export to Excel</button>
          </>
        }
      />
      <div className="admin-card">
        <div className="border-b border-slate-100 p-4"><SearchBox value={search} onChange={setSearch} placeholder="Patient, Patient ID, mobile or invoice" className="max-w-md" /></div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? (
          <Loading />
        ) : !data?.rows.length ? (
          <Empty icon={Wallet} title="No outstanding balances" text="Every invoice is fully paid." />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Patient ID</th><th>Patient Name</th><th>Mobile</th><th>Invoice</th><th className="text-right">Total Bill</th><th className="text-right">Amount Paid</th><th className="text-right">Remaining</th><th>Invoice Date</th><th>Due Date</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {data.rows.map((i) => (
                  <tr key={i.id}>
                    <td className="font-mono text-xs text-brand-700">{i.patient_code}</td>
                    <td className="font-semibold text-ink">{i.patient_name}</td>
                    <td>{i.mobile}</td>
                    <td className="font-mono text-xs">{i.invoice_number}</td>
                    <td className="text-right">{inr(i.total, 2)}</td>
                    <td className="text-right text-emerald-700">{inr(i.amount_paid, 2)}</td>
                    <td className="text-right font-bold text-rose-600">{inr(i.balance, 2)}</td>
                    <td>{fmtDate(i.invoice_date)}</td>
                    <td>{fmtDate(i.due_date)} {i.due_date && i.due_date < t && <Badge tone="red">Overdue</Badge>}</td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn-primary btn-sm" onClick={() => setPay(i)}>Receive Payment</button>
                        <Link to={`/admin/billing/${i.id}`} className="btn-ghost btn-sm">View Invoice</Link>
                        <Link to={`/admin/patients/${i.patient_id}?tab=payments`} className="btn-ghost btn-sm">Payment History</Link>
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
      <PaymentModal open={!!pay} onClose={() => setPay(null)} patient={pay && { id: pay.patient_id, full_name: pay.patient_name, patient_code: pay.patient_code, mobile: pay.mobile }} invoice={pay} onSaved={() => reload(true)} />
    </div>
  );
}
