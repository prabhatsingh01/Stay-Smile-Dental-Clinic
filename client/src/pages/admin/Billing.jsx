import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Ban, ChevronDown, Mail, CreditCard, Download, Edit3, FilePlus2, FileSpreadsheet, FileText, Percent, Plus, Printer, Receipt, Trash2, Wallet } from 'lucide-react';
import { api, fileUrl, qs } from '../../lib/api.js';
import { announceChange, useApi, useDebounced } from '../../lib/hooks.js';
import { METHODS, fmtDate, fmtDateTime, inr, todayStr } from '../../lib/format.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, Card, Empty, ErrorBox, Input, Loading, Modal, PageHeader, Pagination, PatientPicker, SearchBox, Select, StatCard, StatusBadge, Textarea, downloadFile, useToast } from '../../components/admin/ui.jsx';
import { PaymentModal } from '../../components/admin/modals.jsx';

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
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 p-4 md:grid-cols-5">
          <SearchBox value={search} onChange={setSearch} placeholder="Invoice no., patient, Patient ID or mobile" className="col-span-2" />
          <select className="input col-span-2 md:col-span-1" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status">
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
              <thead><tr><th>Invoice</th><th>Date</th><th>Patient</th><th>Mobile</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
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
const ITEM = () => ({ _key: newRef(), treatment_id: null, treatment_name: '', description: '', quantity: 1, rate: '', discount: 0, tooth_number: '', treatment_date: '' });
const EXPENSE = () => ({ _key: newRef(), expense_name: '', description: '', quantity: 1, unit_price: '' });
const MEDICINE = () => ({ _key: newRef(), medicine_name: '', instructions: '', quantity: 1, unit_price: '', dosage: '', frequency: '', duration: '' });
const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(v * 100) / 100;
function SumRow({ label, value, cls = '', strong = false }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'border-t border-line pt-2' : ''}`}><dt className={strong ? 'font-semibold text-ink' : 'text-slate-500'}>{label}</dt><dd className={`font-semibold tabular-nums ${cls}`}>{value}</dd></div>
  );
}
const newRef = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Works out the invoice totals exactly as the server does (the server recalculates and has the final word).
 * subtotal is the one consolidated subtotal shown after the Medicine section: treatments + medicines + other expenses.
 * grandTotal is the final payable amount after the discount.
 */
export function billTotals({ items = [], expenses = [], meds = [], additional = 0, discountType = '', discountValue = 0 }) {
  const treatmentSubtotal = r2(items.reduce((s, i) => s + r2(n(i.quantity || 1) * n(i.rate)), 0));
  const lineDiscounts = r2(items.reduce((s, i) => s + n(i.discount), 0));
  const otherExpensesSubtotal = r2(expenses.reduce((s, e) => s + r2(n(e.quantity) * n(e.unit_price)), 0));
  const medicineSubtotal = r2(meds.reduce((s, m) => s + r2(n(m.quantity) * n(m.unit_price)), 0));
  const subtotal = r2(treatmentSubtotal + medicineSubtotal + otherExpensesSubtotal);
  const additionalCharges = r2(n(additional));
  // Additional charges and per-line discounts exist only on older bills.
  const discountableTotal = r2(subtotal + additionalCharges - lineDiscounts);
  const v = n(discountValue);
  let discountAmount = 0;
  let discountError = '';
  if (String(discountValue).trim() !== '' && (Number.isNaN(Number(discountValue)) || Number(discountValue) < 0)) discountError = 'Enter 0 or more';
  else if (discountType === 'percent') {
    if (v > 100) discountError = 'A percentage must be between 0 and 100';
    else discountAmount = r2((discountableTotal * v) / 100);
  } else if (discountType === 'fixed') {
    if (v > discountableTotal + 0.001) discountError = 'Cannot be more than the subtotal';
    else discountAmount = r2(v);
  }
  return { treatmentSubtotal, medicineSubtotal, otherExpensesSubtotal, subtotal, additionalCharges, lineDiscounts, discountableTotal, discountAmount, discountError, grandTotal: r2(discountableTotal - discountAmount) };
}

/**
 * The subtotals block shown right after the Medicine section (invoice form and invoice view): each section's subtotal
 * on its own line, then the grand total of all the subtotals.
 */
function ConsolidatedSubtotal({ totals }) {
  const line = (label, value) => (
    <div className="flex items-center justify-between gap-4 text-sm">
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-semibold tabular-nums text-ink">{inr(value, 2)}</dd>
    </div>
  );
  return (
    <dl className="space-y-1.5 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3" data-testid="section-subtotals">
      {line('Treatment subtotal', totals.treatmentSubtotal)}
      {line('Medicine subtotal', totals.medicineSubtotal)}
      {line('Other expenses subtotal', totals.otherExpensesSubtotal)}
      <div className="flex items-center justify-between gap-4 border-t border-brand-200 pt-2">
        <dt className="text-sm font-bold text-brand-900">Grand total</dt>
        <dd className="text-lg font-extrabold tabular-nums text-brand-700" data-testid="consolidated-subtotal">{inr(totals.subtotal, 2)}</dd>
      </div>
    </dl>
  );
}

/** Loads the billing catalog (treatments and other expenses) from the database once per form. */
function useCatalog() {
  const [state, setState] = useState({ loading: true, error: null, rows: [] });
  const load = () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    api
      .get('/billing-catalog')
      .then((rows) => setState({ loading: false, error: null, rows }))
      .catch((e) => setState({ loading: false, error: e.message || 'Could not load the list', rows: [] }));
  };
  useEffect(load, []);
  return { ...state, reload: load };
}

const catalogRate = (it) => (it.rate == null ? '' : Number(it.rate));

/**
 * Searchable dropdown of billing catalog items. Only items from the list can be chosen (no free text), so names stay
 * consistent. Shows loading, empty and error states. A name already on an older bill that is no longer in the list
 * is still shown, so the bill can be edited.
 */
export function CatalogSelect({ kind, catalog, value, onSelect, invalid, label, line }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const listId = useId();
  const options = useMemo(() => {
    const all = catalog.rows.filter((r) => r.kind === kind);
    const s = q.trim().toLowerCase();
    return s ? all.filter((r) => r.name.toLowerCase().includes(s) || (r.description || '').toLowerCase().includes(s)) : all;
  }, [catalog.rows, kind, q]);
  useEffect(() => setHi(0), [q, open]);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('touchstart', onDoc);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('touchstart', onDoc);
    };
  }, [open]);
  const choose = (it) => {
    onSelect(it);
    setOpen(false);
    setQ('');
  };
  const openList = () => {
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 0);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, options.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (options[hi]) choose(options[hi]); }
    else if (e.key === 'Escape') setOpen(false);
  };
  const what = kind === 'treatment' ? 'treatment' : 'expense';
  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openList())}
        className={`input flex min-h-[42px] items-center justify-between gap-2 text-left ${invalid ? 'input-error' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}, line ${line}`}
      >
        <span className={`min-w-0 break-words leading-snug ${value ? 'font-semibold text-ink' : 'text-slate-400'}`}>{value || `Select ${what}`}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-line bg-white shadow-soft">
          <div className="border-b border-line p-2">
            <input
              ref={inputRef}
              className="input py-2"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKey}
              placeholder={`Search ${what}s…`}
              role="combobox"
              aria-controls={listId}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-label={`Search ${what}s`}
            />
          </div>
          <ul id={listId} role="listbox" className="scrollbar-thin max-h-60 overflow-y-auto py-1 text-sm">
            {catalog.loading && <li className="px-3 py-2 text-slate-500">Loading {what}s…</li>}
            {!catalog.loading && catalog.error && (
              <li className="px-3 py-2 text-danger">
                Could not load the list. <button type="button" className="font-semibold underline" onClick={catalog.reload}>Try again</button>
              </li>
            )}
            {!catalog.loading && !catalog.error && options.length === 0 && (
              <li className="px-3 py-2 text-slate-500">{q ? `No ${what} matches "${q}".` : `No ${what}s in the list yet.`} The admin can add them in Settings → Billing items.</li>
            )}
            {options.map((it, i) => (
              <li key={it.id} role="option" aria-selected={value === it.name}>
                <button
                  type="button"
                  onMouseEnter={() => setHi(i)}
                  onClick={() => choose(it)}
                  className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left ${i === hi ? 'bg-brand-50' : ''} ${value === it.name ? 'font-semibold text-brand-800' : ''}`}
                >
                  <span className="min-w-0">
                    <span className="block break-words">{it.name}</span>
                    {it.description && <span className="block text-xs text-slate-500">{it.description}</span>}
                  </span>
                  {it.rate != null && <span className="shrink-0 tabular-nums text-slate-600">{inr(it.rate, 2)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const discountLabel = (type, value) => (type === 'percent' ? `Discount (${n(value)}%)` : type === 'fixed' ? 'Discount (fixed)' : 'Discount');

/** Discount type and value: none, a fixed rupee amount, or a percentage of the subtotal. */
export function DiscountFields({ type, value, onType, onValue, error, idPrefix = 'disc' }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
      <div>
        <label className="label" htmlFor={`${idPrefix}-type`}>Discount type</label>
        <select id={`${idPrefix}-type`} className="input" value={type} onChange={(e) => onType(e.target.value)}>
          <option value="">No discount</option>
          <option value="fixed">Fixed (₹)</option>
          <option value="percent">Percent (%)</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${idPrefix}-value`}>{type === 'percent' ? 'Percent (%)' : 'Amount (₹)'}</label>
        <input
          id={`${idPrefix}-value`}
          type="number"
          inputMode="decimal"
          min="0"
          max={type === 'percent' ? 100 : undefined}
          step="0.01"
          className={`input ${error ? 'input-error' : ''}`}
          value={value}
          disabled={!type}
          onChange={(e) => onValue(e.target.value)}
          aria-invalid={!!error}
        />
      </div>
      {error && <p className="field-error col-span-full" role="alert">{error}</p>}
    </div>
  );
}

/**
 * One billing section as a table: <name> | Description | Quantity | Rate/Unit | Total.
 * On wide screens it is a table with a header row; on phones each line becomes a small card with labelled fields.
 * cols: { name, nameKey, descKey, qtyKey, rateKey } ; locked(row) → the row comes from treatment history.
 */
/**
 * A textarea that grows with its text, so long treatment names and descriptions wrap onto new lines and stay fully
 * visible (a single-line input cuts them off). Enter does not add a line break in the name field.
 */
function AutoTextarea({ value, onChange, singleLine = false, className = '', ...rest }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(singleLine ? e.target.value.replace(/[\r\n]+/g, ' ') : e.target.value)}
      onKeyDown={singleLine ? (e) => e.key === 'Enter' && e.preventDefault() : undefined}
      className={`input block min-h-[42px] resize-none overflow-hidden break-words leading-snug ${className}`}
      {...rest}
    />
  );
}

/** Name field with suggestions (treatment or expense names) that also wraps long names. */
function NameField({ value, onChange, suggestions = [], invalid, ...rest }) {
  const [open, setOpen] = useState(false);
  const q = String(value || '').trim().toLowerCase();
  // Suggestions appear once something is typed, in the flow of the page (not floating over the description field).
  const list = q ? suggestions.filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q).slice(0, 6) : [];
  return (
    <div className="relative">
      <AutoTextarea singleLine value={value} onChange={onChange} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyUp={(e) => e.key === 'Escape' && setOpen(false)} className={invalid ? 'input-error' : ''} role="combobox" aria-expanded={open && list.length > 0} aria-autocomplete="list" {...rest} />
      {open && list.length > 0 && (
        <ul role="listbox" className="mt-1 max-h-48 overflow-auto rounded-lg border border-line bg-white py-1 text-sm shadow-sm">
          {list.map((s) => (
            <li key={s} role="option" aria-selected={false}>
              <button type="button" className="block w-full px-3 py-1.5 text-left hover:bg-brand-50" onMouseDown={(e) => { e.preventDefault(); onChange(s); setOpen(false); }}>{s}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LineTable({ title, nameLabel, rows, keys, onChange, onAdd, addLabel, errors = {}, errPrefix, suggestions = [], emptyText, locked = () => false, catalogKind, catalog }) {
  const set = (i, k, v) => onChange(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  // Choosing a catalog item fills in its name, its description (unless one was typed) and its rate per unit (when the
  // list has one). Quantity stays editable and the line total is worked out from quantity × rate.
  const pick = (i, it) =>
    onChange(rows.map((x, j) => (j === i ? { ...x, [keys.name]: it.name, [keys.desc]: String(x[keys.desc] || '').trim() ? x[keys.desc] : it.description || '', [keys.rate]: it.rate == null ? x[keys.rate] : catalogRate(it), [keys.qty]: x[keys.qty] || 1 } : x)));
  const err = (i, k) => errors[`${errPrefix}.${i}.${k}`];
  // The header row and every line share this grid, so each heading sits exactly above its field.
  const grid = 'md:grid md:grid-cols-[minmax(0,1fr)_4.75rem_7rem_7rem_2.25rem] md:items-start md:gap-x-2';
  return (
    <Card title={title} bodyClass="p-0" actions={<button type="button" className="btn-secondary btn-sm" onClick={onAdd}><Plus className="h-4 w-4" /> {addLabel}</button>}>
      <div className={`hidden border-b border-line bg-brand-50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${grid}`} role="row">
        <span role="columnheader" className="pl-3.5">{nameLabel} / Description</span>
        <span role="columnheader" className="pr-3.5 text-right">Qty</span>
        <span role="columnheader" className="pr-3.5 text-right">Rate/Unit (₹)</span>
        <span role="columnheader" className="text-right">Total (₹)</span>
        <span className="sr-only">Remove</span>
      </div>
      {rows.length === 0 && <p className="px-4 py-4 text-sm text-slate-500">{emptyText}</p>}
      <div className="divide-y divide-line">
        {rows.map((row, i) => {
          const lock = locked(row);
          const total = r2(n(row[keys.qty] || (lock ? 1 : 0)) * n(row[keys.rate]));
          const lbl = 'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 md:hidden';
          return (
            <div key={row._key || (row.treatment_id ? `t${row.treatment_id}` : i)} className={`grid grid-cols-2 gap-2 px-4 py-3 ${grid} ${lock ? 'bg-brand-50/40' : ''}`}>
              <div className="col-span-2 min-w-0 md:col-span-1">
                <span className={lbl}>{nameLabel}</span>
                {lock ? (
                  <p className="break-words py-2 pl-3.5 text-sm font-semibold leading-snug text-ink">{row[keys.name]} <Badge tone="teal" className="ml-1">From history</Badge>{row.tooth_number && <span className="block text-xs font-normal text-slate-500">Tooth {row.tooth_number}</span>}</p>
                ) : catalogKind ? (
                  <CatalogSelect kind={catalogKind} catalog={catalog} value={row[keys.name] || ''} onSelect={(it) => pick(i, it)} invalid={!!err(i, keys.name)} label={nameLabel} line={i + 1} />
                ) : (
                  <NameField value={row[keys.name] || ''} onChange={(v) => set(i, keys.name, v)} suggestions={suggestions} invalid={!!err(i, keys.name)} maxLength={150} aria-label={`${nameLabel} name, line ${i + 1}`} placeholder="Choose or type" />
                )}
                <span className={`${lbl} mt-2`}>Description</span>
                <AutoTextarea value={row[keys.desc] || ''} onChange={(v) => set(i, keys.desc, v)} maxLength={500} aria-label={`Description, line ${i + 1}`} placeholder="Description (optional)" className="md:mt-1.5 text-[13px] text-ink-soft" />
              </div>
              <div>
                <span className={lbl}>Quantity</span>
                <input type="number" inputMode="decimal" min="0.01" step="1" className={`input text-right ${err(i, keys.qty) ? 'input-error' : ''}`} value={lock ? 1 : row[keys.qty]} disabled={lock} onChange={(e) => set(i, keys.qty, e.target.value)} aria-label={`Quantity, line ${i + 1}`} />
              </div>
              <div>
                <span className={lbl}>Rate/Unit (₹)</span>
                <input type="number" inputMode="decimal" min="0" step="0.01" className={`input text-right ${err(i, keys.rate) ? 'input-error' : ''}`} value={row[keys.rate]} disabled={lock} onChange={(e) => set(i, keys.rate, e.target.value)} aria-label={`Rate per unit, line ${i + 1}`} placeholder="0.00" />
              </div>
              <div className="flex items-center justify-between md:block md:py-2 md:text-right">
                <span className={`${lbl} mb-0`}>Total</span>
                <span className="font-bold tabular-nums text-ink">{inr(total, 2)}</span>
                {n(row.discount) > 0 && <span className="block text-[11px] text-success">− {inr(row.discount, 2)} line discount</span>}
              </div>
              <div className="flex items-center justify-end">
                <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove line ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
              </div>
              {(err(i, keys.name) || err(i, keys.qty) || err(i, keys.rate)) && <p className="field-error col-span-2 md:col-span-5">{err(i, keys.name) || err(i, keys.qty) || err(i, keys.rate)}</p>}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function InvoiceForm() {
  const { id } = useParams();
  const editing = !!id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { settings } = useSettings();
  const [patient, setPatient] = useState(null);
  const [h, setH] = useState({ invoice_date: todayStr(), dentist_name: settings.doctors[0], treatment_date: todayStr(), additional_charges: 0, notes: '' });
  const catalog = useCatalog();
  const [items, setItems] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [meds, setMeds] = useState([]);
  const [disc, setDisc] = useState({ type: '', value: '' });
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
        setH({ invoice_date: inv.invoice_date, dentist_name: inv.dentist_name || '', treatment_date: inv.treatment_date || '', additional_charges: inv.additional_charges, notes: inv.notes || '' });
        setItems(inv.items.map((i) => ({ _key: `i${i.id}`, treatment_id: i.treatment_id || null, treatment_name: i.treatment_name, quantity: i.quantity, rate: i.rate, discount: i.discount, treatment_date: i.treatment_date || '', tooth_number: i.tooth_number || '', description: i.description || '' })));
        setExpenses(inv.expenses.map((e) => ({ _key: `e${e.id}`, expense_name: e.expense_name, description: e.description || '', expense_date: e.expense_date || '', quantity: e.quantity, unit_price: e.unit_price })));
        setMeds(inv.medications.map((m) => ({ _key: `m${m.id}`, medicine_name: m.medicine_name, instructions: m.instructions || '', duration: m.duration || '', medication_date: m.medication_date || '', quantity: m.quantity ?? 1, unit_price: m.unit_price ?? '', dosage: m.dosage || '', frequency: m.frequency || '' })));
        setDisc({ type: inv.discount_type || '', value: inv.discount_type ? inv.discount_value : '' });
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
    const t = billTotals({ items, expenses, meds, additional: h.additional_charges, discountType: disc.type, discountValue: disc.value });
    const adv = !editing && applyAdvance ? Math.min(advance, t.grandTotal) : 0;
    const prev = editing ? prevPaid : adv;
    const current = n(pay.amount);
    return { ...t, prev, current, remaining: r2(t.grandTotal - prev - current) };
  }, [items, expenses, meds, h.additional_charges, disc, pay.amount, applyAdvance, advance, editing, prevPaid]);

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
    if (calc.discountError) {
      setErrors({ discount_value: calc.discountError, _: `Discount: ${calc.discountError}.` });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const body = {
        patient_id: patient.id,
        ...h,
        additional_charges: n(h.additional_charges),
        discount_type: disc.type || null,
        discount_value: disc.type ? n(disc.value) : 0,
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
    <div className="mx-auto max-w-7xl">
      <PageHeader title={editing ? 'Edit invoice' : 'Create New Bill'} subtitle={editing ? 'Invoice number stays the same. Totals are recalculated by the server.' : 'Enter the Patient ID to load treatments that are ready to bill. The invoice number is generated when you save.'} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Card title="Bill details">
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              <div className="sm:col-span-2 md:col-span-3">
                <PatientPicker label="Patient ID" value={patient} onChange={choosePatient} error={errors.patient_id} disabled={editing && prevPaid > 0} />
              </div>
              <Input label="Patient Name" value={patient?.full_name || ''} disabled />
              <Input label="Mobile Number" value={patient?.mobile || ''} disabled />
              <Input label="Patient ID" value={patient?.patient_code || ''} disabled />
              <Input label="Invoice Date" type="date" value={h.invoice_date} onChange={(e) => setH({ ...h, invoice_date: e.target.value })} />
              <Input label="Treatment Date" type="date" value={h.treatment_date} onChange={(e) => setH({ ...h, treatment_date: e.target.value })} />
              <Select label="Doctor" value={h.dentist_name} onChange={(e) => setH({ ...h, dentist_name: e.target.value })}>
                {[...new Set([...settings.doctors, h.dentist_name].filter(Boolean))].map((d) => <option key={d}>{d}</option>)}
              </Select>
            </div>
          </Card>

          {patient && (
            <Card title={`Treatments ready to bill for ${patient.patient_code}`} bodyClass="p-0">
              {unbilled.loading ? (
                <p className="px-4 py-3 text-sm text-slate-500">Loading treatments…</p>
              ) : billable.length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-500">No unbilled treatments. Record completed treatments in the patient&apos;s history, or add a treatment line below.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {billable.map((t) => (
                    <li key={t.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-brand-50/50">
                        <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={selectedIds.has(t.id)} onChange={() => toggleTreatment(t)} />
                        <span className="min-w-0 flex-1">
                          <b className="font-semibold">{t.treatment_name}</b>
                          <span className="block text-xs text-slate-500">{[t.tooth_number && `Tooth ${t.tooth_number}`, fmtDate(t.treatment_date), t.dentist_name, t.status === 'in_progress' ? 'In progress' : t.status === 'on this invoice' ? 'On this invoice' : 'Completed'].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="font-semibold tabular-nums">{inr(t.estimated_cost, 2)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {errors.items && <p className="field-error">{errors.items}</p>}
          <LineTable
            title="Treatment"
            nameLabel="Treatment"
            rows={items}
            keys={{ name: 'treatment_name', desc: 'description', qty: 'quantity', rate: 'rate' }}
            onChange={setItems}
            onAdd={() => setItems([...items, ITEM()])}
            addLabel="Add treatment"
            errors={errors}
            errPrefix="items"
            catalogKind="treatment"
            catalog={catalog}
            emptyText="No treatment lines yet. Tick a treatment above or add one from the list (for example Check-up)."
            locked={(row) => !!row.treatment_id}
          />

          <LineTable
            title="Other Expenses"
            nameLabel="Expense"
            rows={expenses}
            keys={{ name: 'expense_name', desc: 'description', qty: 'quantity', rate: 'unit_price' }}
            onChange={setExpenses}
            onAdd={() => setExpenses([...expenses, EXPENSE()])}
            addLabel="Add expense"
            errors={errors}
            errPrefix="expenses"
            catalogKind="expense"
            catalog={catalog}
            emptyText="No other expenses (laboratory work, crown fabrication, X-rays and similar)."
          />

          <LineTable
            title="Other Medicines"
            nameLabel="Medicines"
            rows={meds}
            keys={{ name: 'medicine_name', desc: 'instructions', qty: 'quantity', rate: 'unit_price' }}
            onChange={setMeds}
            onAdd={() => setMeds([...meds, MEDICINE()])}
            addLabel="Add medicine"
            errors={errors}
            errPrefix="medications"
            emptyText="No medicines on this bill."
          />

          <ConsolidatedSubtotal totals={calc} />

          <Card title="Notes">
            <Textarea value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} placeholder="Shown on the printed invoice" />
          </Card>
        </div>
        <div className="min-w-0 space-y-6 xl:sticky xl:top-20 xl:self-start">
          <Card title="Bill summary">
            <dl className="space-y-2 text-sm">
              <SumRow label="Grand total (all subtotals)" value={inr(calc.subtotal, 2)} />
              {calc.additionalCharges > 0 && <SumRow label="Additional charges (older bill)" value={inr(calc.additionalCharges, 2)} />}
              {calc.lineDiscounts > 0 && <SumRow label="Line discounts (older bill)" value={`− ${inr(calc.lineDiscounts, 2)}`} cls="text-success" />}
            </dl>
            <div className="mt-4 rounded-xl border border-line bg-brand-50/40 p-3">
              <DiscountFields type={disc.type} value={disc.value} onType={(t) => setDisc({ type: t, value: t ? disc.value : '' })} onValue={(v) => setDisc({ ...disc, value: v })} error={calc.discountError || errors.discount_value} />
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <SumRow label={discountLabel(disc.type, disc.value)} value={`− ${inr(calc.discountAmount, 2)}`} cls="text-success" />
              <div className="flex justify-between rounded-lg bg-brand-50 px-3 py-2 text-base"><dt className="font-semibold text-brand-900">Final payable amount</dt><dd className="font-extrabold tabular-nums text-brand-700">{inr(calc.grandTotal, 2)}</dd></div>
              <SumRow label="Previously paid" value={inr(calc.prev, 2)} />
              {!editing && <SumRow label="Current payment" value={inr(calc.current, 2)} />}
              <div className="flex justify-between rounded-lg bg-danger-light px-3 py-2 text-base"><dt className="font-semibold text-danger">Outstanding balance</dt><dd className="font-extrabold tabular-nums text-danger">{inr(Math.max(0, calc.remaining), 2)}</dd></div>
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
                <Input label="Amount (₹)" type="number" inputMode="decimal" min="0" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} error={errors['payment.amount']} hint="Partial payments are fine" />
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
/** A read-only billing section: table on wide screens, labelled cards on phones. */
function ViewSection({ title, nameLabel, rows, empty }) {
  return (
    <Card title={title} bodyClass="p-0">
      {rows.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">{empty}</p>
      ) : (
        <>
          <table className="tbl hidden w-full table-fixed md:table">
            <colgroup><col className="w-[30%]" /><col className="w-[26%]" /><col className="w-[12%]" /><col className="w-[16%]" /><col className="w-[16%]" /></colgroup>
            <thead><tr><th>{nameLabel}</th><th>Description</th><th className="text-right">Quantity</th><th className="text-right">Rate/Unit</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="whitespace-normal break-words font-semibold">{r.name}{r.badge && <Badge tone="teal" className="ml-1.5">{r.badge}</Badge>}</td>
                  <td className="whitespace-normal break-words text-xs text-slate-600">{r.desc || '—'}</td>
                  <td className="text-right tabular-nums">{Number(r.qty)}</td>
                  <td className="text-right tabular-nums">{inr(r.rate, 2)}</td>
                  <td className="text-right font-semibold tabular-nums">{inr(r.total, 2)}{r.note && <span className="block text-[11px] font-normal text-success">{r.note}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-line md:hidden">
            {rows.map((r) => (
              <li key={r.key} className="px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold text-ink">{r.name}{r.badge && <Badge tone="teal" className="ml-1.5">{r.badge}</Badge>}</p>
                  <p className="font-bold tabular-nums">{inr(r.total, 2)}</p>
                </div>
                {r.desc && <p className="mt-0.5 text-xs text-slate-500">{r.desc}</p>}
                <p className="mt-1 text-xs text-slate-500">Quantity {Number(r.qty)} × {inr(r.rate, 2)}{r.note ? ` · ${r.note}` : ''}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** Apply, change or remove the discount of an existing bill. The server recalculates and checks it. */
function DiscountModal({ open, onClose, inv, onSaved }) {
  const toast = useToast();
  const [d, setD] = useState({ type: '', value: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setD({ type: inv.discount_type || '', value: inv.discount_type ? inv.discount_value : '' });
      setErr('');
    }
  }, [open, inv]);
  const v = Number(d.value) || 0;
  let amount = 0;
  let localErr = '';
  if (String(d.value).trim() !== '' && (Number.isNaN(Number(d.value)) || Number(d.value) < 0)) localErr = 'Enter 0 or more';
  else if (d.type === 'percent') v > 100 ? (localErr = 'A percentage must be between 0 and 100') : (amount = Math.round(inv.grand_subtotal * v) / 100);
  else if (d.type === 'fixed') v > inv.grand_subtotal + 0.001 ? (localErr = 'Cannot be more than the subtotal') : (amount = v);
  amount = Math.round(amount * 100) / 100;
  const total = Math.round((inv.grand_subtotal - amount) * 100) / 100;
  if (!localErr && total + 0.001 < inv.amount_paid) localErr = `The total would fall below the ${inr(inv.amount_paid, 2)} already paid`;
  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      await api.patch(`/invoices/${inv.id}/discount`, { discount_type: d.type || null, discount_value: d.type ? v : 0 });
      toast(d.type ? 'Discount applied' : 'Discount removed');
      onSaved();
      onClose();
    } catch (e) {
      setErr(e.fields?.discount_value ? `${e.message}` : e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={`Discount on ${inv.invoice_number}`} size="sm" footer={<><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn-primary" disabled={busy || !!localErr} onClick={save}>{busy ? 'Saving…' : 'Save discount'}</button></>}>
      <div className="space-y-4 text-sm">
        <DiscountFields idPrefix="dm" type={d.type} value={d.value} onType={(t) => setD({ type: t, value: t ? d.value : '' })} onValue={(val) => setD({ ...d, value: val })} error={localErr} />
        <dl className="space-y-1.5 rounded-xl bg-slate-50 p-3">
          <SumRow label="Subtotal" value={inr(inv.grand_subtotal, 2)} />
          <SumRow label={discountLabel(d.type, d.value)} value={`− ${inr(amount, 2)}`} cls="text-success" />
          <SumRow label="Final payable amount" value={inr(total, 2)} strong />
          <SumRow label="Already paid" value={inr(inv.amount_paid, 2)} />
        </dl>
        {err && <p className="rounded-lg bg-danger-light px-3 py-2 text-danger" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}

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
  const [discOpen, setDiscOpen] = useState(false);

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
  // One consolidated subtotal: treatments + medicines + other expenses (the stored category totals).
  const totals = { treatmentSubtotal: Number(inv.subtotal), medicineSubtotal: Number(inv.medicine_total), otherExpensesSubtotal: Number(inv.expense_total) };
  totals.subtotal = r2(totals.treatmentSubtotal + totals.medicineSubtotal + totals.otherExpensesSubtotal);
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
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total invoice amount" value={inr(inv.total, 2)} icon={FileText} />
        <StatCard label="Amount received" value={inr(inv.amount_paid, 2)} icon={Wallet} tone="green" />
        <StatCard label="Remaining balance" value={inr(Math.max(0, inv.balance), 2)} icon={Receipt} tone="red" />
        <div className="admin-card flex flex-col justify-center gap-1 p-4"><span className="text-xs text-slate-500">Status</span><StatusBadge status={inv.status} />{inv.emailed_at && <span className="text-xs text-success">Emailed {fmtDateTime(inv.emailed_at)}</span>}</div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
      <ViewSection title="Treatment" nameLabel="Treatment" empty="No treatment charges."
        rows={inv.items.map((it) => ({ key: it.id, name: it.treatment_name, badge: it.treatment_id ? 'From history' : null, desc: [it.tooth_number && `Tooth ${it.tooth_number}`, it.description].filter(Boolean).join(' · '), qty: it.quantity, rate: it.rate, total: it.amount, note: Number(it.discount) > 0 ? `incl. line discount ${inr(it.discount, 2)}` : null }))} />
      <ViewSection title="Other Expenses" nameLabel="Expense" empty="No other expenses."
        rows={inv.expenses.map((e) => ({ key: e.id, name: e.expense_name, desc: e.description, qty: e.quantity, rate: e.unit_price, total: e.amount }))} />
      <ViewSection title="Other Medicines" nameLabel="Medicines" empty="No medicines."
        rows={inv.medications.map((m) => ({ key: m.id, name: m.medicine_name, desc: [m.instructions, m.dosage, m.frequency, m.duration].filter(Boolean).join(' · '), qty: m.quantity ?? 1, rate: m.unit_price, total: m.amount }))} />
      <ConsolidatedSubtotal totals={totals} />
      </div>
      <div className="min-w-0 space-y-6">
        <Card title="Invoice summary" actions={inv.status !== 'cancelled' && <button type="button" className="btn-secondary btn-sm" onClick={() => setDiscOpen(true)}><Percent className="h-4 w-4" /> {inv.discount_type ? 'Change discount' : 'Apply discount'}</button>}>
          <dl className="space-y-2 text-sm">
            <SumRow label="Grand total (all subtotals)" value={inr(totals.subtotal, 2)} />
            {inv.additional_charges > 0 && <SumRow label="Additional charges" value={inr(inv.additional_charges, 2)} />}
            {inv.line_discounts > 0 && <SumRow label="Line discounts" value={`− ${inr(inv.line_discounts, 2)}`} cls="text-success" />}
            <SumRow label={discountLabel(inv.discount_type, inv.discount_value)} value={`− ${inr(inv.discount_amount, 2)}`} cls="text-success" />
            <div className="flex justify-between rounded-lg bg-brand-50 px-3 py-2 text-base"><dt className="font-semibold text-brand-900">Final payable amount</dt><dd className="font-extrabold tabular-nums text-brand-700">{inr(inv.total, 2)}</dd></div>
            <SumRow label="Amount received" value={inr(inv.amount_paid, 2)} cls="text-success" />
            <div className="flex justify-between rounded-lg bg-danger-light px-3 py-2"><dt className="font-semibold text-danger">Outstanding balance</dt><dd className="font-extrabold tabular-nums text-danger">{inr(Math.max(0, inv.balance), 2)}</dd></div>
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
      <DiscountModal open={discOpen} onClose={() => setDiscOpen(false)} inv={inv} onSaved={() => { reload(true); announceChange(); }} />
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
  const { isAdmin } = useAuth();
  return (
    <div>
      <PageHeader
        title="Outstanding Payments"
        subtitle={data ? `${data.total} invoices · ${inr(data.totalBalance, 2)} pending` : 'Patients with pending balances'}
        actions={
          // Exports (statement PDF, Excel) are for the admin only; the API refuses them for staff too.
          isAdmin && (
            <>
              <a href={fileUrl('/invoices/outstanding/statement.pdf')} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><Printer className="h-4 w-4" /> Print Outstanding Statement</a>
              <button type="button" className="btn-secondary btn-sm" onClick={() => downloadFile(fileUrl('/reports/outstanding?format=xlsx'))}><FileSpreadsheet className="h-4 w-4" /> Export to Excel</button>
            </>
          )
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
              <thead><tr><th>Patient ID</th><th>Patient Name</th><th>Mobile</th><th>Invoice</th><th className="text-right">Total Bill</th><th className="text-right">Amount Paid</th><th className="text-right">Remaining</th><th>Invoice Date</th><th className="text-right">Actions</th></tr></thead>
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
