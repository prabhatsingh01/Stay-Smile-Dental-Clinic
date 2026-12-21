import { Router } from 'express';
import { db } from '../db/index.js';
import { httpError } from '../middleware/index.js';
import { sendWorkbook } from '../services/excel.js';
import { listPatients, INVOICE_AGG, TREATMENT_SELECT } from '../services/queries.js';
import { methodLabel } from '../services/pdf.js';
import { today, addDays, ageFromDob, formatTime12 } from '../services/time.js';
import { listPayments } from './payments.js';
import { PAYMENT_METHODS } from './schemas.js';

const r = Router();

const cap = (s) => (s ? String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '');
const range = (q) => ({ from: q.from || addDays(today(), -29), to: q.to || today() });
const sum = (rows, k) => Math.round(rows.reduce((s, r) => s + Number(r[k] || 0), 0) * 100) / 100;

const PATIENT_COLS = [
  { header: 'Patient ID', key: 'patient_code', width: 15 },
  { header: 'Patient Name', key: 'full_name', width: 24 },
  { header: 'Mobile', key: 'mobile', width: 13 },
  { header: 'Alternate Mobile', key: 'alt_mobile', width: 13 },
  { header: 'Email', key: 'email', width: 24 },
  { header: 'Gender', key: 'gender', value: (r) => cap(r.gender), width: 9 },
  { header: 'Age', key: 'age', value: (r) => r.age ?? ageFromDob(r.dob), type: 'number', width: 6 },
  { header: 'Address', key: 'address', width: 32 },
  { header: 'Registration Date', key: 'registration_date', type: 'date', width: 14 },
  { header: 'Last Visit', key: 'last_visit', type: 'date', width: 13 },
  { header: 'Next Appointment', key: 'next_appointment', type: 'date', width: 14 },
  { header: 'Total Treatment Cost', key: 'total_billed', type: 'money', width: 15 },
  { header: 'Total Paid', key: 'total_paid', type: 'money', width: 13 },
  { header: 'Outstanding Balance', key: 'outstanding', type: 'money', width: 15 },
  { header: 'Medical History', key: 'medical_history', width: 28 },
  { header: 'Allergies', key: 'allergies', width: 20 },
  { header: 'Existing Conditions', key: 'conditions', width: 22 },
  { header: 'Emergency Contact', key: 'emergency', value: (r) => [r.emergency_contact_name, r.emergency_contact_phone].filter(Boolean).join(' · '), width: 22 },
  { header: 'Status', key: 'status', value: (r) => cap(r.status), width: 10 },
];

const APPT_COLS = [
  { header: 'Date', key: 'appointment_date', type: 'date', width: 13 },
  { header: 'Time', key: 'time', value: (r) => formatTime12(r.appointment_time), width: 10 },
  { header: 'Patient ID', key: 'patient_code', width: 15 },
  { header: 'Patient Name', key: 'patient_name', width: 24 },
  { header: 'Mobile', key: 'mobile', width: 13 },
  { header: 'Dentist', key: 'doctor_name', width: 20 },
  { header: 'Treatment', key: 'treatment', width: 26 },
  { header: 'Status', key: 'status', value: (r) => cap(r.status), width: 13 },
  { header: 'Follow-up', key: 'is_follow_up', value: (r) => (r.is_follow_up ? 'Yes' : 'No'), width: 10 },
  { header: 'Source', key: 'source', value: (r) => cap(r.source), width: 10 },
  { header: 'Notes', key: 'notes', width: 30 },
];

const TXN_COLS = [
  { header: 'Transaction ID', key: 'transaction_id', width: 18 },
  { header: 'Receipt Number', key: 'receipt_number', width: 17 },
  { header: 'Patient ID', key: 'patient_code', width: 15 },
  { header: 'Patient Name', key: 'patient_name', width: 22 },
  { header: 'Payment Date', key: 'pay_date', type: 'date', width: 13 },
  { header: 'Payment Time', key: 'pay_time', width: 10 },
  { header: 'Payment Method', key: 'method', value: (r) => methodLabel(r.method), width: 14 },
  { header: 'Invoice Number', key: 'invoice_number', value: (r) => r.invoice_number || 'Advance', width: 16 },
  { header: 'Amount Received', key: 'amount', type: 'money', width: 15 },
  { header: 'Payment Status', key: 'status', value: (r) => cap(r.status), width: 12 },
  { header: 'Received By', key: 'received_by_name', width: 16 },
  { header: 'Reference', key: 'reference', width: 18 },
];

function methodSummary(rows) {
  const ok = rows.filter((r) => r.status === 'success');
  const total = sum(ok, 'amount');
  const data = PAYMENT_METHODS.map((m) => {
    const list = ok.filter((r) => r.method === m);
    const amount = sum(list, 'amount');
    return { method: methodLabel(m), count: list.length, amount, percent: total ? Math.round((amount / total) * 1000) / 10 : 0 };
  });
  return {
    title: 'Payment Method Summary',
    subtitle: 'Successful transactions only',
    columns: [
      { header: 'Payment Method', key: 'method', width: 18 },
      { header: 'Transactions', key: 'count', type: 'number', width: 13 },
      { header: 'Amount', key: 'amount', type: 'money', width: 16 },
      { header: 'Share', key: 'percent', type: 'percent', width: 10 },
    ],
    rows: data,
    totals: { method: 'Total', count: ok.length, amount: total, percent: total ? 100 : 0 },
  };
}

const REPORTS = {
  async patients(q) {
    const ids = q.ids ? String(q.ids).split(',').map(Number).filter(Boolean) : undefined;
    const { rows } = await listPatients({ ids, search: q.search, status: q.status, from: q.from, to: q.to, balance: q.balance }, { limit: 100000, sort: 'oldest' });
    const scope = ids ? `${ids.length} selected patients` : q.search || q.from || q.to || q.balance || q.status ? 'Filtered patients' : 'All patients';
    return [{ title: 'Patient Records', subtitle: `${scope} · generated ${today()}`, columns: PATIENT_COLS, rows, totals: { patient_code: 'Total', total_billed: sum(rows, 'total_billed'), total_paid: sum(rows, 'total_paid'), outstanding: sum(rows, 'outstanding') } }];
  },
  async 'patient-registrations'(q) {
    const { from, to } = range(q);
    const { rows } = await listPatients({ from, to }, { limit: 100000, sort: 'oldest' });
    return [{ title: 'Patient Registration Report', subtitle: `${from} to ${to} · ${rows.length} patients`, columns: PATIENT_COLS.slice(0, 10), rows }];
  },
  async appointments(q, kind = 'all') {
    const { from, to } = range(q);
    const params = [from, to];
    let extra = '';
    if (kind === 'missed') extra = `AND a.status IN ('overdue','not_visited')`;
    if (kind === 'followups') extra = 'AND a.is_follow_up';
    if (q.patient_id) {
      params.push(Number(q.patient_id));
      extra += ` AND a.patient_id = $${params.length}`;
    }
    const dateFilter = q.patient_id && !q.from ? 'TRUE' : 'a.appointment_date BETWEEN $1 AND $2';
    const rows = await db.many(
      `SELECT a.*, p.patient_code FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id
       WHERE ${dateFilter} ${extra} AND ($1::date IS NOT NULL AND $2::date IS NOT NULL) ORDER BY a.appointment_date, a.appointment_time`,
      params,
    );
    const title = { all: 'Appointment Report', missed: 'Missed Appointment Report', followups: 'Follow-up Report' }[kind];
    const byStatus = Object.entries(rows.reduce((m, r) => ((m[cap(r.status)] = (m[cap(r.status)] || 0) + 1), m), {})).map(([status, count]) => ({ status, count }));
    return [
      { title, subtitle: q.patient_id && !q.from ? `Patient appointment history · ${rows.length} records` : `${from} to ${to} · ${rows.length} appointments`, columns: APPT_COLS, rows },
      { title: 'By Status', columns: [{ header: 'Status', key: 'status', width: 18 }, { header: 'Appointments', key: 'count', type: 'number', width: 14 }], rows: byStatus, totals: { status: 'Total', count: rows.length } },
    ];
  },
  missed: (q) => REPORTS.appointments(q, 'missed'),
  followups: (q) => REPORTS.appointments(q, 'followups'),
  async treatments(q) {
    const { from, to } = range(q);
    const params = [from, to];
    let where = 't.treatment_date BETWEEN $1 AND $2';
    if (q.patient_id) {
      params.push(Number(q.patient_id));
      where = `t.patient_id = $3 AND ($1::date IS NOT NULL AND $2::date IS NOT NULL)`;
    }
    const rows = await db.many(
      `SELECT * FROM (${TREATMENT_SELECT} WHERE ${where}) x ORDER BY x.treatment_date, x.id`,
      params,
    );
    const dist = Object.values(rows.reduce((m, r) => ((m[r.treatment_name] = m[r.treatment_name] || { treatment: r.treatment_name, count: 0, cost: 0 }), m[r.treatment_name].count++, (m[r.treatment_name].cost += Number(r.estimated_cost)), m), {}));
    return [
      {
        title: q.patient_id ? 'Patient Treatment History' : 'Treatment Report',
        subtitle: q.patient_id ? `${rows[0]?.patient_name || ''} ${rows[0]?.patient_code || ''}` : `${from} to ${to}`,
        columns: [
          { header: 'Treatment Date', key: 'treatment_date', type: 'date', width: 14 },
          { header: 'Patient ID', key: 'patient_code', width: 15 },
          { header: 'Patient Name', key: 'patient_name', width: 22 },
          { header: 'Treatment', key: 'treatment_name', width: 26 },
          { header: 'Tooth No.', key: 'tooth_number', width: 10 },
          { header: 'Description', key: 'description', width: 30 },
          { header: 'Status', key: 'status', value: (r) => cap(r.status), width: 12 },
          { header: 'Treatment Cost', key: 'estimated_cost', type: 'money', width: 14 },
          { header: 'Invoice', key: 'invoice_number', value: (r) => r.invoice_number || 'Not billed', width: 16 },
          { header: 'Next Visit', key: 'next_visit_date', type: 'date', width: 13 },
          { header: 'Dentist', key: 'dentist_name', width: 18 },
          { header: 'Clinical Notes', key: 'clinical_notes', width: 30 },
        ],
        rows,
      },
      { title: 'Treatment Distribution', columns: [{ header: 'Treatment', key: 'treatment', width: 28 }, { header: 'Count', key: 'count', type: 'number', width: 10 }, { header: 'Treatment Charges', key: 'cost', type: 'money', width: 16 }], rows: dist, totals: { treatment: 'Total', count: rows.length, cost: sum(dist, 'cost') } },
    ];
  },
  async transactions(q) {
    const { rows } = await listPayments(q, { limit: 100000 });
    const ok = rows.filter((r) => r.status === 'success');
    const label = q.ids ? 'Selected transactions' : q.method ? `${String(q.method).split(',').map(methodLabel).join(', ')} transactions` : 'All transactions';
    return [
      { title: 'Transactions', subtitle: `${label}${q.from || q.to ? ` · ${q.from || '…'} to ${q.to || '…'}` : ''} · totals count successful payments only`, columns: TXN_COLS, rows, totals: { transaction_id: 'Total received', amount: sum(ok, 'amount') } },
      methodSummary(rows),
    ];
  },
  async 'daily-collection'(q) {
    const { from, to } = range(q);
    const rows = await db.many(
      `SELECT d::date::text AS date, COUNT(y.id)::int AS count, COALESCE(SUM(y.amount),0) AS total,
        ${PAYMENT_METHODS.map((m) => `COALESCE(SUM(y.amount) FILTER (WHERE y.method='${m}'),0) AS ${m}`).join(', ')}
       FROM generate_series($1::date, $2::date, interval '1 day') d
       LEFT JOIN payments y ON y.status='success' AND (y.paid_at AT TIME ZONE 'Asia/Kolkata')::date = d::date
       GROUP BY d ORDER BY d`,
      [from, to],
    );
    const cols = [{ header: 'Date', key: 'date', type: 'date', width: 13 }, { header: 'Transactions', key: 'count', type: 'number', width: 12 }, ...PAYMENT_METHODS.map((m) => ({ header: methodLabel(m), key: m, type: 'money', width: 13 })), { header: 'Total Collection', key: 'total', type: 'money', width: 16 }];
    const totals = Object.fromEntries([['date', 'Total'], ['count', sum(rows, 'count')], ['total', sum(rows, 'total')], ...PAYMENT_METHODS.map((m) => [m, sum(rows, m)])]);
    return [{ title: 'Daily Collection Report', subtitle: `${from} to ${to}`, columns: cols, rows, totals }];
  },
  async 'monthly-collection'(q) {
    const to = q.to || today();
    const from = q.from || `${addDays(to, -365).slice(0, 8)}01`;
    const rows = await db.many(
      `SELECT to_char(m,'Mon YYYY') AS month, COUNT(y.id)::int AS count, COALESCE(SUM(y.amount),0) AS total,
        ${PAYMENT_METHODS.map((k) => `COALESCE(SUM(y.amount) FILTER (WHERE y.method='${k}'),0) AS ${k}`).join(', ')}
       FROM generate_series(date_trunc('month',$1::date), date_trunc('month',$2::date), interval '1 month') m
       LEFT JOIN payments y ON y.status='success' AND date_trunc('month', y.paid_at AT TIME ZONE 'Asia/Kolkata') = m
       GROUP BY m ORDER BY m`,
      [from, to],
    );
    const cols = [{ header: 'Month', key: 'month', width: 12 }, { header: 'Transactions', key: 'count', type: 'number', width: 12 }, ...PAYMENT_METHODS.map((m) => ({ header: methodLabel(m), key: m, type: 'money', width: 13 })), { header: 'Total Collection', key: 'total', type: 'money', width: 16 }];
    const totals = Object.fromEntries([['month', 'Total'], ['count', sum(rows, 'count')], ['total', sum(rows, 'total')], ...PAYMENT_METHODS.map((m) => [m, sum(rows, m)])]);
    return [{ title: 'Monthly Collection Report', subtitle: `${from} to ${to}`, columns: cols, rows, totals }];
  },
  async revenue(q) {
    const sheets = await REPORTS['monthly-collection'](q);
    sheets[0].title = 'Revenue Report';
    sheets[0].subtitle += ' · revenue = successful payments received';
    return sheets;
  },
  async 'payment-methods'(q) {
    const { from, to } = range(q);
    const { rows } = await listPayments({ from, to }, { limit: 100000 });
    const s = methodSummary(rows);
    s.title = 'Payment Method Report';
    s.subtitle = `${from} to ${to} · successful transactions only`;
    return [s];
  },
  // Billed amounts by category. Lab/other expenses are pass-through costs, so they are kept apart from
  // treatment charges and never counted as clinic revenue; revenue reports use payments actually received.
  async 'billing-categories'(q) {
    const { from, to } = range(q);
    const rows = await db.many(
      `SELECT to_char(date_trunc('month', invoice_date), 'Mon YYYY') AS month, COUNT(*)::int AS invoices,
         COALESCE(SUM(subtotal),0) AS treatment, COALESCE(SUM(discount_total),0) AS discount,
         COALESCE(SUM(expense_total),0) AS expenses, COALESCE(SUM(medicine_total),0) AS medicines,
         COALESCE(SUM(additional_charges),0) AS additional, COALESCE(SUM(total),0) AS total
       FROM invoices WHERE status <> 'cancelled' AND invoice_date BETWEEN $1 AND $2
       GROUP BY date_trunc('month', invoice_date) ORDER BY date_trunc('month', invoice_date)`,
      [from, to],
    );
    const cols = [
      { header: 'Month', key: 'month', width: 12 },
      { header: 'Invoices', key: 'invoices', type: 'number', width: 10 },
      { header: 'Treatment Charges', key: 'treatment', type: 'money', width: 16 },
      { header: 'Discounts', key: 'discount', type: 'money', width: 13 },
      { header: 'Other / Lab Expenses', key: 'expenses', type: 'money', width: 17 },
      { header: 'Medicine Charges', key: 'medicines', type: 'money', width: 15 },
      { header: 'Additional Charges', key: 'additional', type: 'money', width: 15 },
      { header: 'Total Invoiced', key: 'total', type: 'money', width: 15 },
    ];
    const totals = Object.fromEntries([['month', 'Total'], ...cols.slice(1).map((c) => [c.key, sum(rows, c.key)])]);
    return [{ title: 'Billing by Category', subtitle: `${from} to ${to} · invoiced amounts (not payments received) · lab expenses shown separately`, columns: cols, rows, totals }];
  },
  async outstanding(q) {
    const rows = await db.many(
      `SELECT x.*, x.total - x.amount_paid AS balance FROM (${INVOICE_AGG} WHERE i.status <> 'cancelled' ${q.patient_id ? 'AND i.patient_id = $1' : ''}) x
       WHERE x.total - x.amount_paid > 0.009 ORDER BY x.invoice_date, x.id`,
      q.patient_id ? [Number(q.patient_id)] : [],
    );
    return [
      {
        title: 'Outstanding Payment Report',
        subtitle: `As on ${today()} · ${rows.length} invoices`,
        columns: [
          { header: 'Patient ID', key: 'patient_code', width: 15 },
          { header: 'Patient Name', key: 'patient_name', width: 22 },
          { header: 'Mobile', key: 'mobile', width: 13 },
          { header: 'Invoice Number', key: 'invoice_number', width: 16 },
          { header: 'Invoice Date', key: 'invoice_date', type: 'date', width: 13 },
          { header: 'Total Bill', key: 'total', type: 'money', width: 14 },
          { header: 'Amount Paid', key: 'amount_paid', type: 'money', width: 14 },
          { header: 'Remaining Amount', key: 'balance', type: 'money', width: 15 },
        ],
        rows,
        totals: { patient_code: 'Total', total: sum(rows, 'total'), amount_paid: sum(rows, 'amount_paid'), balance: sum(rows, 'balance') },
      },
    ];
  },
};

/**
 * Clinic-wide financial reports are for admins only. This is enforced here on the server, so staff cannot
 * reach them through the API, a typed URL or browser developer tools.
 */
export const ADMIN_ONLY_REPORTS = new Set(['transactions', 'daily-collection', 'monthly-collection', 'revenue', 'payment-methods', 'billing-categories']);

r.get('/', (req, res) => res.json(Object.keys(REPORTS).filter((k) => req.user.role === 'admin' || !ADMIN_ONLY_REPORTS.has(k))));

r.get('/:type', async (req, res) => {
  const build = REPORTS[req.params.type];
  if (!build) throw httpError(404, 'Unknown report');
  // Update 5: exporting data (Excel downloads) is for the admin only. Staff can still see the on-screen previews
  // of the non-financial reports, but every export request from a staff account is refused here on the server.
  if (req.query.format === 'xlsx' && req.user.role !== 'admin') throw httpError(403, 'Exports are available to the admin only.');
  // Staff may export one patient's own payment history, but never clinic-wide figures.
  const patientScoped = req.params.type === 'transactions' && req.query.patient_id && !req.query.ids;
  if (ADMIN_ONLY_REPORTS.has(req.params.type) && req.user.role !== 'admin' && !patientScoped) throw httpError(403, 'Financial reports are available to admins only.');
  const sheets = await build(req.query);
  if (req.query.format === 'xlsx') {
    return sendWorkbook(res, `staysmile-${req.params.type}-${today()}.xlsx`, sheets);
  }
  // JSON preview for the Reports page: plain values, no formatter functions.
  res.json(
    sheets.map((s) => ({
      title: s.title,
      subtitle: s.subtitle,
      columns: s.columns.map(({ header, key, type }) => ({ header, key, type })),
      rows: s.rows.slice(0, 500).map((r) => Object.fromEntries(s.columns.map((c) => [c.key, typeof c.value === 'function' ? c.value(r) : r[c.key]]))),
      totalRows: s.rows.length,
      totals: s.totals || null,
    })),
  );
});

export default r;
