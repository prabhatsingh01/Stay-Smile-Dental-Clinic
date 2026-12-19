import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Banknote, CalendarDays, CreditCard, Download, Eye, FileSpreadsheet, Globe, IndianRupee, Printer, RotateCcw, Smartphone, Wallet, PiggyBank, Plus } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, fileUrl, qs } from '../../lib/api.js';
import { announceChange, useApi, useDebounced } from '../../lib/hooks.js';
import { METHODS, METHOD_COLORS, fmtDate, fmtDateTime, fmtTime, inr, inrCompact } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader, Pagination, SearchBox, Select, StatCard, StatusBadge, Tabs, Textarea, downloadFile, useToast } from '../../components/admin/ui.jsx';
import { PaymentModal } from '../../components/admin/modals.jsx';

const tip = { contentStyle: { borderRadius: 12, border: '1px solid #d9e6f2', fontSize: 12 } };
const n = (v) => Number(v) || 0;
const GROUPS = { cash: ['cash'], upi: ['upi'], card: ['debit_card', 'credit_card'], online: ['online'], other: ['bank_transfer', 'other'] };

function pivot(rows, keyField) {
  const map = {};
  rows.forEach((r) => {
    const k = r[keyField];
    map[k] = map[k] || { key: k };
    map[k][r.method] = (map[k][r.method] || 0) + r.amount;
  });
  return Object.values(map);
}

export default function Payments() {
  const [params] = useSearchParams();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [range, setRange] = useState({ from: '', to: '' });
  const [breakdown, setBreakdown] = useState('daily');
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ method: '', status: '' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set());
  const [view, setView] = useState(null);
  const [reverse, setReverse] = useState(null);
  const [receive, setReceive] = useState(false);
  const ds = useDebounced(search);
  // Clinic-wide analytics are admin-only (the API refuses them to staff). Staff get today's operational figures.
  const summary = useApi(isAdmin ? `/payments/summary${qs(range)}` : null, { interval: 30000 });
  const todayInfo = useApi(isAdmin ? null : '/payments/today', { interval: 30000 });
  const filters = { search: ds, ...f, ...range };
  const list = useApi(`/payments${qs({ ...filters, page, limit: 25 })}`, { interval: 30000 });
  useEffect(() => setPage(1), [ds, f, range]);

  useEffect(() => {
    const focus = params.get('focus');
    if (focus) api.get(`/payments/${focus}`).then(setView).catch(() => {});
  }, [params]);

  const reloadAll = () => {
    if (isAdmin) summary.reload(true);
    else todayInfo.reload(true);
    list.reload(true);
    announceChange();
  };
  const s = summary.data?.totals;
  const chartData = useMemo(() => {
    if (!summary.data) return [];
    if (breakdown === 'daily') return summary.data.daily.map((d) => ({ label: new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }), Cash: d.cash, UPI: d.upi, Card: d.card, Other: d.other }));
    const rows = pivot(breakdown === 'weekly' ? summary.data.weekly : summary.data.monthly, breakdown === 'weekly' ? 'week' : 'month');
    return rows.map((r) => ({
      label: breakdown === 'weekly' ? `Wk ${fmtDate(r.key, { year: undefined })}` : new Date(`${r.key}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
      Cash: r.cash || 0, UPI: r.upi || 0, Card: (r.debit_card || 0) + (r.credit_card || 0), Other: (r.online || 0) + (r.bank_transfer || 0) + (r.other || 0),
    }));
  }, [summary.data, breakdown]);

  const xlsx = (extra) => downloadFile(fileUrl(`/reports/transactions${qs({ format: 'xlsx', ...extra })}`));
  const allOnPage = list.data?.rows.length > 0 && list.data.rows.every((r) => selected.has(r.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title={isAdmin ? 'Payments & Revenue Analytics' : 'Payments & Collections'}
        subtitle={isAdmin ? 'All revenue figures are calculated from successful payment transactions only' : "Receive payments and issue receipts. A patient's full payment history is on their profile."}
        actions={
          <>
            {isAdmin && <input type="date" className="input w-auto py-1.5" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From date" />}
            {isAdmin && <input type="date" className="input w-auto py-1.5" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To date" />}
            <button type="button" className="btn-primary btn-sm" onClick={() => setReceive(true)}><Plus className="h-4 w-4" /> Receive payment</button>
          </>
        }
      />
      {!isAdmin && (
        <>
          <ErrorBox error={todayInfo.error} onRetry={todayInfo.reload} />
          {!todayInfo.data ? (
            <Loading />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <StatCard label="Today's Collection" value={inr(todayInfo.data.today_collection)} icon={IndianRupee} tone="green" />
              <StatCard label="Payments Today" value={todayInfo.data.payments_today} icon={CreditCard} tone="sky" />
              <StatCard label="Outstanding Patient Balance" value={inr(todayInfo.data.outstanding_balance)} sub={`${todayInfo.data.patients_with_balance} patients`} icon={Wallet} tone="red" />
              <Link to="/admin/outstanding" className="admin-card flex items-center justify-center gap-2 p-4 text-sm font-semibold text-brand-700 hover:bg-brand-50"><Wallet className="h-4 w-4" /> View outstanding balances</Link>
            </div>
          )}
        </>
      )}
      {isAdmin && summary.error && <ErrorBox error={summary.error} onRetry={summary.reload} />}
      {!isAdmin ? null : !s ? (
        <Loading />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard label="Total Amount Received" value={inr(s.total_received)} sub={`${s.transactions} transactions`} icon={IndianRupee} tone="green" />
          <StatCard label="Today's Collection" value={inr(s.today)} icon={CalendarDays} />
          <StatCard label="This Month's Collection" value={inr(s.this_month)} icon={CalendarDays} tone="sky" />
          <StatCard label="This Year's Collection" value={inr(s.this_year)} icon={CalendarDays} tone="purple" />
          <StatCard label="Outstanding Amount" value={inr(s.outstanding)} sub={`${s.outstanding_invoices} invoices`} icon={Wallet} tone="red" />
          <StatCard label="Advance Payments" value={inr(s.advance)} sub="Not yet applied to an invoice" icon={PiggyBank} tone="purple" />
          <StatCard label="Total Cash Received" value={inr(s.cash)} icon={Banknote} />
          <StatCard label="Total UPI Received" value={inr(s.upi)} icon={Smartphone} tone="sky" />
          <StatCard label="Total Card Payments" value={inr(s.card)} sub="Debit + credit" icon={CreditCard} tone="purple" />
          <StatCard label="Total Online Payments" value={inr(s.online)} icon={Globe} tone="amber" />
          <StatCard label="Bank Transfers" value={inr(s.bank_transfer)} icon={IndianRupee} tone="teal" />
          <StatCard label="Refunds & Reversals" value={inr(n(s.refunded) + n(s.reversed))} sub={`${s.refund_count} transactions · refunded ${inr(s.refunded)}`} icon={RotateCcw} tone="red" />
        </div>
      )}

      {isAdmin && summary.data && (
        <Card title={`Billed by category ${range.from || range.to ? '(selected range)' : '(all time)'}`} actions={<span className="text-xs text-slate-400">From invoices, not payments</span>}>
          <div className="grid gap-4 text-sm sm:grid-cols-5">
            {[
              ['Treatment charges (after discounts)', summary.data.billed.treatment, 'Clinic revenue'],
              ['Other / lab expenses', summary.data.billed.expenses, 'Pass-through, not clinic revenue'],
              ['Medication charges', summary.data.billed.medicines],
              ['Additional charges', summary.data.billed.additional],
              ['Total billed', summary.data.billed.total],
            ].map(([k, v, note]) => (
              <div key={k} className="rounded-lg bg-brand-50/60 p-3">
                <p className="text-xs text-slate-500">{k}</p>
                <p className="text-lg font-bold text-ink">{inr(v, 2)}</p>
                {note && <p className="text-[11px] text-slate-400">{note}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {isAdmin && summary.data && (
        <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
          <Card title={`Payment methods ${range.from || range.to ? '(selected range)' : '(all time)'}`}>
            {summary.data.rangeTotal === 0 ? (
              <Empty title="No payments in this range" />
            ) : (
              <>
                <div style={{ height: 200 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={summary.data.byMethod.filter((m) => m.amount > 0)} dataKey="amount" nameKey="method" innerRadius={50} outerRadius={80} paddingAngle={2}>
                        {summary.data.byMethod.filter((m) => m.amount > 0).map((m) => <Cell key={m.method} fill={METHOD_COLORS[m.method]} />)}
                      </Pie>
                      <Tooltip {...tip} formatter={(v, k) => [inr(v), METHODS[k]]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <table className="mt-2 w-full text-sm">
                  <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Method</th><th className="text-right">Txns</th><th className="text-right">Amount</th><th className="text-right">Share</th></tr></thead>
                  <tbody>
                    {summary.data.byMethod.map((m) => (
                      <tr key={m.method} className="border-t border-slate-100">
                        <td className="py-1.5"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: METHOD_COLORS[m.method] }} />{METHODS[m.method]}</td>
                        <td className="text-right">{m.count}</td>
                        <td className="text-right font-semibold">{inr(m.amount)}</td>
                        <td className="text-right text-slate-500">{m.percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </Card>
          <Card title="Collection breakdown" className="xl:col-span-2" actions={<Tabs tabs={[{ key: 'daily', label: 'Daily' }, { key: 'weekly', label: 'Weekly' }, { key: 'monthly', label: 'Monthly' }]} value={breakdown} onChange={setBreakdown} />}>
            <div style={{ height: 320 }}>
              <ResponsiveContainer>
                <BarChart data={chartData} margin={{ left: -10, right: 8, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                  <YAxis tickFormatter={inrCompact} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip {...tip} formatter={(v) => inr(v)} cursor={{ fill: 'rgba(22,119,201,0.06)' }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Cash" stackId="a" fill={METHOD_COLORS.cash} />
                  <Bar dataKey="UPI" stackId="a" fill={METHOD_COLORS.upi} />
                  <Bar dataKey="Card" stackId="a" fill={METHOD_COLORS.debit_card} />
                  <Bar dataKey="Other" stackId="a" fill={METHOD_COLORS.online} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      <Card
        title={isAdmin ? 'Transaction history' : "Today's transactions"}
        bodyClass="p-0"
        actions={
          isAdmin ? <details className="relative">
            <summary className="btn-secondary btn-sm cursor-pointer list-none"><FileSpreadsheet className="h-4 w-4" /> Export to Excel</summary>
            <div className="absolute right-0 z-20 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-soft">
              {[
                ['Export all transactions', {}],
                [`Export selected (${selected.size})`, { ids: [...selected].join(',') }, !selected.size],
                ['Export by date range / filters', { ...filters, method: f.method }, !(range.from || range.to || f.method || f.status || ds)],
                ['Export cash transactions', { method: GROUPS.cash.join(','), ...range }],
                ['Export UPI transactions', { method: GROUPS.upi.join(','), ...range }],
                ['Export card transactions', { method: GROUPS.card.join(','), ...range }],
                ['Export online transactions', { method: GROUPS.online.join(','), ...range }],
              ].map(([label, p, disabled]) => (
                <button key={label} type="button" disabled={disabled} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:text-slate-300" onClick={() => xlsx(p)}>
                  {label}
                </button>
              ))}
            </div>
          </details> : <span className="text-xs text-slate-500">{list.data?.scope === 'today' ? "Showing today's transactions" : ''}</span>
        }
      >
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 p-4 md:grid-cols-4">
          <SearchBox value={search} onChange={setSearch} placeholder="Transaction ID, receipt, patient, Patient ID or invoice" className="col-span-2" />
          <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} aria-label="Payment method">
            <option value="">All methods</option>
            {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Payment status">
            <option value="">All statuses</option>
            <option value="success">Success</option>
            <option value="refunded">Refunded</option>
            <option value="reversed">Reversed</option>
          </select>
        </div>
        <ErrorBox error={list.error} onRetry={list.reload} />
        {list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.rows.length ? (
          <Empty icon={CreditCard} title="No transactions found" />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-8"><input type="checkbox" checked={allOnPage} onChange={() => setSelected((x) => { const n = new Set(x); list.data.rows.forEach((r) => (allOnPage ? n.delete(r.id) : n.add(r.id))); return n; })} aria-label="Select all" /></th>
                  <th>Transaction ID</th><th>Receipt No.</th><th>Patient ID</th><th>Patient Name</th><th>Date</th><th>Time</th><th>Method</th><th>Invoice</th><th className="text-right">Amount</th><th>Status</th><th>Received By</th><th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((p) => (
                  <tr key={p.id}>
                    <td><input type="checkbox" checked={selected.has(p.id)} onChange={() => setSelected((x) => { const n = new Set(x); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; })} aria-label={`Select ${p.transaction_id}`} /></td>
                    <td className="font-mono text-xs">{p.transaction_id}</td>
                    <td className="font-mono text-xs">{p.receipt_number}</td>
                    <td className="font-mono text-xs text-brand-700">{p.patient_code}</td>
                    <td className="font-semibold text-ink">{p.patient_name}</td>
                    <td>{fmtDate(p.pay_date)}</td>
                    <td>{fmtTime(p.pay_time)}</td>
                    <td><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: METHOD_COLORS[p.method] }} />{METHODS[p.method]}</td>
                    <td className="font-mono text-xs">{p.invoice_number || <Badge tone="sky">Advance</Badge>}</td>
                    <td className={`text-right font-semibold ${p.status === 'success' ? 'text-emerald-700' : 'text-slate-400 line-through'}`}>{inr(p.amount, 2)}</td>
                    <td><StatusBadge status={p.status} /></td>
                    <td>{p.received_by_name || '—'}</td>
                    <td className="text-right">
                      <div className="flex justify-end gap-0.5">
                        <button type="button" className="btn-ghost btn-sm" title="View transaction" onClick={() => api.get(`/payments/${p.id}`).then(setView)}><Eye className="h-4 w-4" /></button>
                        <a className="btn-ghost btn-sm" title="Download receipt" href={fileUrl(`/payments/${p.id}/receipt.pdf?download=1`)}><Download className="h-4 w-4" /></a>
                        <a className="btn-ghost btn-sm" title="Print receipt" href={fileUrl(`/payments/${p.id}/receipt.pdf`)} target="_blank" rel="noreferrer"><Printer className="h-4 w-4" /></a>
                        <Link className="btn-ghost btn-sm" title="View patient" to={`/admin/patients/${p.patient_id}?tab=payments`}><Wallet className="h-4 w-4" /></Link>
                        {isAdmin && p.status === 'success' && <button type="button" className="btn-ghost btn-sm text-rose-600" title="Refund / reverse" onClick={() => setReverse(p)}><RotateCcw className="h-4 w-4" /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.data && <Pagination page={page} limit={25} total={list.data.total} onPage={setPage} />}
      </Card>

      <Modal open={!!view} onClose={() => setView(null)} title={`Transaction ${view?.transaction_id || ''}`} footer={view && <><a className="btn-secondary" href={fileUrl(`/payments/${view.id}/receipt.pdf?download=1`)}><Download className="h-4 w-4" /> Receipt</a><a className="btn-primary" href={fileUrl(`/payments/${view.id}/receipt.pdf`)} target="_blank" rel="noreferrer"><Printer className="h-4 w-4" /> Print</a></>}>
        {view && (
          <>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {[['Receipt number', view.receipt_number], ['Status', <StatusBadge key="s" status={view.status} />], ['Patient', `${view.patient_name} (${view.patient_code})`], ['Mobile', view.mobile], ['Date & time', fmtDateTime(view.paid_at)], ['Method', METHODS[view.method]], ['Invoice', view.invoice_number || 'Advance payment'], ['Amount', inr(view.amount, 2)], ['Reference', view.reference || '—'], ['Received by', view.received_by_name || '—'], ['Notes', view.notes || '—']].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>
              ))}
            </dl>
            {view.status !== 'success' && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800"><b className="capitalize">{view.status}</b> by {view.reversed_by_name} on {fmtDateTime(view.reversed_at)}: {view.reversal_reason}</p>}
            <h3 className="mt-5 text-sm font-semibold">Audit trail</h3>
            <ul className="mt-2 space-y-1 text-xs text-slate-600">
              {view.audit?.map((a) => <li key={a.id}>{fmtDateTime(a.created_at)} · <b>{a.action}</b> by {a.user_name || 'system'}{a.details?.reason ? ` · ${a.details.reason}` : ''}</li>)}
            </ul>
          </>
        )}
      </Modal>
      <ReverseModal payment={reverse} onClose={() => setReverse(null)} onDone={() => { toast('Transaction updated. Totals recalculated.'); reloadAll(); }} />
      <PaymentModal open={receive} onClose={() => setReceive(false)} onSaved={reloadAll} />
    </div>
  );
}

function ReverseModal({ payment, onClose, onDone }) {
  const [type, setType] = useState('refunded');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReason('');
    setErr('');
  }, [payment]);
  if (!payment) return null;
  const go = async () => {
    setBusy(true);
    try {
      await api.post(`/payments/${payment.id}/reverse`, { type, reason });
      onDone();
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Refund / reverse transaction" size="sm" footer={<button type="button" className="btn-danger" disabled={busy || reason.trim().length < 3} onClick={go}>Confirm</button>}>
      <p className="text-sm text-slate-600">{payment.transaction_id} · {inr(payment.amount, 2)} from {payment.patient_name}. The transaction is kept for the record, excluded from revenue, and the patient's balance is recalculated. This is logged in the audit trail.</p>
      <div className="mt-4 space-y-3">
        <Select label="Type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="refunded">Refund (money returned to patient)</option>
          <option value="reversed">Reverse (entered in error)</option>
        </Select>
        <Textarea label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
        {err && <p className="text-sm text-rose-600">{err}</p>}
      </div>
    </Modal>
  );
}
