import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PassThrough } from 'node:stream';
import PDFDocument from 'pdfkit';
import { getSetting } from './settings.js';
import { formatDate, formatTime12, today } from './time.js';

const LOGO = fileURLToPath(new URL('../../assets/logo.png', import.meta.url));

// Brand colours, matching the clinic theme (client/src/index.css).
const TEAL = '#1677c9'; // primary blue (name kept for the existing drawing code)
const SKY = '#e6f2fc';
const INK = '#1d2b3a';
const MUTED = '#66788a';
const LINE = '#d9e6f2';
const M = 42; // page margin
const W = 595.28 - M * 2; // A4 width minus margins

// The standard PDF fonts have no rupee glyph, so amounts are written as "Rs.".
export const rs = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const METHOD = { cash: 'Cash', upi: 'UPI', debit_card: 'Debit Card', credit_card: 'Credit Card', online: 'Online', bank_transfer: 'Bank Transfer', other: 'Other' };
export const methodLabel = (m) => METHOD[m] || m;
const dt = (d) => (d instanceof Date ? d : new Date(d));
const istDateTime = (d) =>
  dt(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function start(res, filename, download) {
  const doc = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Title: filename, Author: 'Stay Smile Dental Care' } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename}"`);
  doc.pipe(res);
  return doc;
}

async function header(doc, title, subtitle = '') {
  const clinic = await getSetting('clinic');
  // Clinic logo (server/assets/logo.png); falls back to a plain circle if the file is missing.
  if (fs.existsSync(LOGO)) doc.image(LOGO, M - 4, M - 6, { width: 46, height: 46 });
  else doc.circle(M + 18, M + 18, 18).fill(TEAL);
  doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(17).text(clinic.name, M + 46, M + 2);
  doc.fillColor(INK).font('Helvetica').fontSize(9.5).text(clinic.doctor, M + 46, M + 22);
  doc.fillColor(MUTED).fontSize(8.5).text(clinic.address, M + 46, M + 35, { width: 300 });
  doc.text(`Phone: ${[clinic.phoneDisplay, clinic.phone2Display].filter(Boolean).join(' / ')}${clinic.email ? `   Email: ${clinic.email}` : ''}`, M + 46, doc.y + 1, { width: 300 });
  doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(15).text(title.toUpperCase(), M, M + 4, { width: W, align: 'right' });
  if (subtitle) doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(subtitle, M, M + 24, { width: W, align: 'right' });
  const y = Math.max(doc.y, M + 70) + 8;
  doc.moveTo(M, y).lineTo(M + W, y).lineWidth(1.5).strokeColor(TEAL).stroke();
  doc.y = y + 12;
  return clinic;
}

function keyValues(doc, pairs, cols = 2) {
  const colW = W / cols;
  const top = doc.y;
  let maxY = top;
  pairs.forEach(([k, v], i) => {
    const x = M + (i % cols) * colW;
    const y = top + Math.floor(i / cols) * 30;
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text(k.toUpperCase(), x, y, { width: colW - 10 });
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(9.5).text(v == null || v === '' ? '-' : String(v), x, y + 10, { width: colW - 10, height: 14, ellipsis: true });
    maxY = Math.max(maxY, y + 26);
  });
  doc.y = maxY + 4;
}

function section(doc, title) {
  ensureSpace(doc, 50);
  doc.moveDown(0.4);
  doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(10.5).text(title, M, doc.y);
  doc.moveDown(0.3);
}

function ensureSpace(doc, h) {
  if (doc.y + h > doc.page.height - M - 30) doc.addPage();
}

/** columns: [{ label, width (fraction), align }] ; rows: array of arrays of strings */
function table(doc, columns, rows, { emptyText = 'No records.' } = {}) {
  const widths = columns.map((c) => c.width * W);
  const drawHead = () => {
    const y = doc.y;
    doc.rect(M, y, W, 18).fill(SKY);
    let x = M;
    columns.forEach((c, i) => {
      doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(8).text(c.label, x + 4, y + 5, { width: widths[i] - 8, align: c.align || 'left' });
      x += widths[i];
    });
    doc.y = y + 20;
  };
  drawHead();
  if (!rows.length) {
    doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(8.5).text(emptyText, M + 4, doc.y + 2);
    doc.moveDown(0.6);
    return;
  }
  for (const row of rows) {
    const heights = row.map((cell, i) => doc.font('Helvetica').fontSize(8.5).heightOfString(String(cell ?? '-'), { width: widths[i] - 8 }));
    const h = Math.max(...heights) + 8;
    if (doc.y + h > doc.page.height - M - 30) {
      doc.addPage();
      drawHead();
    }
    const y = doc.y;
    let x = M;
    row.forEach((cell, i) => {
      doc.fillColor(INK).font('Helvetica').fontSize(8.5).text(String(cell ?? '-'), x + 4, y + 4, { width: widths[i] - 8, align: columns[i].align || 'left' });
      x += widths[i];
    });
    doc.moveTo(M, y + h).lineTo(M + W, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = y + h + 1;
  }
  doc.x = M;
}

function totals(doc, lines) {
  ensureSpace(doc, lines.length * 18 + 10);
  const x = M + W * 0.55;
  const w = W * 0.45;
  doc.moveDown(0.5);
  for (const [label, value, strong] of lines) {
    const y = doc.y;
    if (strong) doc.rect(x, y - 3, w, 18).fill(SKY);
    doc.fillColor(strong ? TEAL : INK).font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 10 : 9);
    doc.text(label, x + 6, y, { width: w / 2 });
    doc.text(value, x + w / 2, y, { width: w / 2 - 6, align: 'right' });
    doc.y = y + 17;
  }
  doc.x = M;
}

function footer(doc, note) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // Writing inside the bottom margin would make PDFKit add a new page, so lift the margin while drawing the footer.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - M + 4;
    doc.moveTo(M, y - 8).lineTo(M + W, y - 8).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text(note, M, y - 2, { width: W * 0.75, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, M, y - 2, { width: W, align: 'right', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
}

function signature(doc, clinic) {
  ensureSpace(doc, 70);
  doc.moveDown(2.5);
  const y = doc.y;
  doc.moveTo(M + W - 170, y).lineTo(M + W, y).lineWidth(0.8).strokeColor(INK).stroke();
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(9).text(clinic.doctor, M + W - 170, y + 5, { width: 170, align: 'center' });
  doc.fillColor(MUTED).font('Helvetica').fontSize(8).text('Doctor’s signature', M + W - 170, y + 17, { width: 170, align: 'center' });
}

/** Renders any of the PDF builders below into a Buffer (used for email attachments). */
export async function pdfBuffer(builder, data) {
  const sink = new PassThrough();
  sink.setHeader = () => {};
  const chunks = [];
  sink.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => {
    sink.on('end', resolve);
    sink.on('error', reject);
  });
  await builder(sink, data, true);
  await done;
  return Buffer.concat(chunks);
}

export async function invoicePdf(res, inv, download) {
  const doc = start(res, `${inv.invoice_number}.pdf`, download);
  const clinic = await header(doc, 'Invoice', `${inv.invoice_number}  ·  ${formatDate(inv.invoice_date)}`);
  keyValues(
    doc,
    [
      ['Patient', inv.patient_name],
      ['Patient ID', inv.patient_code],
      ['Mobile', inv.mobile],
      ['Invoice date', formatDate(inv.invoice_date)],
      ['Dentist', inv.dentist_name || clinic.doctor],
      ['Treatment date', formatDate(inv.treatment_date)],
      ['Payment due', formatDate(inv.due_date)],
      ['Status', inv.status.toUpperCase()],
    ],
    4,
  );
  if (inv.items?.length) {
    section(doc, 'Treatment charges');
    table(
      doc,
      [
        { label: '#', width: 0.05 },
        { label: 'Treatment', width: 0.33 },
        { label: 'Tooth', width: 0.08 },
        { label: 'Date', width: 0.12 },
        { label: 'Qty', width: 0.06, align: 'right' },
        { label: 'Rate', width: 0.12, align: 'right' },
        { label: 'Discount', width: 0.11, align: 'right' },
        { label: 'Amount', width: 0.13, align: 'right' },
      ],
      inv.items.map((it, i) => [i + 1, it.description ? `${it.treatment_name}\n${it.description}` : it.treatment_name, it.tooth_number || '-', formatDate(it.treatment_date) || '-', it.quantity, rs(it.rate), rs(it.discount), rs(it.amount)]),
    );
  }
  if (inv.expenses?.length) {
    section(doc, 'Other / additional expenses (laboratory and other charges)');
    table(
      doc,
      [
        { label: 'Expense', width: 0.27 },
        { label: 'Description', width: 0.28 },
        { label: 'Date', width: 0.12 },
        { label: 'Qty', width: 0.07, align: 'right' },
        { label: 'Unit price', width: 0.13, align: 'right' },
        { label: 'Total', width: 0.13, align: 'right' },
      ],
      inv.expenses.map((e) => [e.expense_name, e.description || '-', formatDate(e.expense_date) || '-', e.quantity, rs(e.unit_price), rs(e.amount)]),
    );
  }
  if (inv.medications?.length) {
    section(doc, 'Medicines');
    table(
      doc,
      [
        { label: 'Medicine', width: 0.27 },
        { label: 'Duration', width: 0.16 },
        { label: 'Date', width: 0.13 },
        { label: 'Qty', width: 0.1, align: 'right' },
        { label: 'Unit price', width: 0.17, align: 'right' },
        { label: 'Total', width: 0.17, align: 'right' },
      ],
      inv.medications.map((m) => [[m.medicine_name, [m.dosage, m.frequency].filter(Boolean).join(' · ')].filter(Boolean).join('\n'), m.duration || '-', formatDate(m.medication_date), m.quantity, rs(m.unit_price), rs(m.amount)]),
    );
  }
  const paid = Number(inv.amount_paid || 0);
  const balance = Math.max(0, inv.total - paid);
  totals(doc, [
    ['Treatment charges', rs(inv.subtotal)],
    ['Other / lab expenses', rs(inv.expense_total)],
    ['Medication charges', rs(inv.medicine_total)],
    ['Discounts', `- ${rs(inv.discount_total)}`],
    ['Additional charges', rs(inv.additional_charges)],
    ['Total invoice amount', rs(inv.total), true],
    ['Amount received', rs(paid)],
    ['Outstanding balance', rs(balance), true],
  ]);
  if (inv.payments?.length) {
    section(doc, 'Payments received');
    table(
      doc,
      [
        { label: 'Receipt', width: 0.2 },
        { label: 'Date', width: 0.25 },
        { label: 'Method', width: 0.2 },
        { label: 'Status', width: 0.15 },
        { label: 'Amount', width: 0.2, align: 'right' },
      ],
      inv.payments.map((p) => [p.receipt_number, istDateTime(p.paid_at), methodLabel(p.method), p.status, rs(p.amount)]),
    );
  }
  if (inv.notes) {
    section(doc, 'Notes');
    doc.fillColor(INK).font('Helvetica').fontSize(9).text(inv.notes, { width: W });
  }
  signature(doc, clinic);
  footer(doc, `${clinic.name} · ${[clinic.phoneDisplay, clinic.phone2Display].filter(Boolean).join(' / ')} · This is a computer-generated invoice.`);
  doc.end();
}

export async function receiptPdf(res, p, download) {
  const doc = start(res, `${p.receipt_number}.pdf`, download);
  const clinic = await header(doc, 'Payment Receipt', `${p.receipt_number}  ·  ${istDateTime(p.paid_at)}`);
  if (p.status !== 'success') {
    doc.save().rotate(-25, { origin: [300, 400] }).fillColor('#dc2626').opacity(0.15).font('Helvetica-Bold').fontSize(80).text(p.status.toUpperCase(), 80, 360).restore();
    doc.opacity(1);
  }
  keyValues(
    doc,
    [
      ['Receipt number', p.receipt_number],
      ['Transaction ID', p.transaction_id],
      ['Payment date & time', istDateTime(p.paid_at)],
      ['Patient', p.patient_name],
      ['Patient ID', p.patient_code],
      ['Mobile', p.mobile],
      ['Payment method', methodLabel(p.method)],
      ['Reference', p.reference],
      ['Invoice', p.invoice_number || (p.is_advance ? 'Advance payment' : '-')],
      ['Received by', p.received_by_name],
      ['Status', p.status.toUpperCase()],
    ],
    3,
  );
  doc.moveDown(0.5);
  const y = doc.y;
  doc.roundedRect(M, y, W, 54, 6).fill(SKY);
  doc.fillColor(MUTED).font('Helvetica').fontSize(9).text('AMOUNT RECEIVED', M + 16, y + 12);
  doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(22).text(rs(p.amount), M + 16, y + 24);
  if (p.invoice_number) {
    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(`Invoice total ${rs(p.invoice_total)}  ·  Paid to date ${rs(p.invoice_paid)}  ·  Balance ${rs(Math.max(0, p.invoice_total - p.invoice_paid))}`, M + 200, y + 22, { width: W - 216, align: 'right' });
  }
  doc.y = y + 70;
  if (p.status !== 'success' && p.reversal_reason) {
    doc.fillColor('#b91c1c').font('Helvetica-Bold').fontSize(9).text(`${p.status.toUpperCase()} on ${istDateTime(p.reversed_at)}: ${p.reversal_reason}`, M, doc.y, { width: W });
  }
  signature(doc, clinic);
  footer(doc, `${clinic.name} · ${clinic.phoneDisplay} · Thank you for your payment.`);
  doc.end();
}

export async function patientRecordPdf(res, { patient: p, appointments, treatments, medications, invoices, payments }, download) {
  const doc = start(res, `${p.patient_code}-record.pdf`, download);
  const clinic = await header(doc, 'Patient Record', `${p.patient_code}  ·  Printed ${formatDate(today())}`);
  keyValues(
    doc,
    [
      ['Patient ID', p.patient_code],
      ['Full name', p.full_name],
      ['Gender', p.gender],
      ['Age', p.age != null ? `${p.age} yrs` : '-'],
      ['Mobile', p.mobile],
      ['Alternate mobile', p.alt_mobile],
      ['Email', p.email],
      ['Registered', formatDate(p.registration_date)],
      ['Emergency contact', [p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join(' · ')],
      ['Total billed', rs(p.total_billed)],
      ['Total paid', rs(p.total_paid)],
      ['Outstanding', rs(Math.max(0, p.outstanding))],
    ],
    4,
  );
  doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text('ADDRESS', M, doc.y);
  doc.fillColor(INK).fontSize(9).text(p.address || '-', { width: W });
  section(doc, 'Medical information');
  table(
    doc,
    [
      { label: 'Medical history', width: 0.34 },
      { label: 'Allergies', width: 0.33 },
      { label: 'Existing conditions', width: 0.33 },
    ],
    [[p.medical_history || '-', p.allergies || '-', p.conditions || '-']],
  );
  section(doc, 'Appointments');
  table(
    doc,
    [
      { label: 'Date', width: 0.16 },
      { label: 'Time', width: 0.12 },
      { label: 'Treatment', width: 0.32 },
      { label: 'Dentist', width: 0.22 },
      { label: 'Status', width: 0.18 },
    ],
    appointments.map((a) => [formatDate(a.appointment_date), formatTime12(a.appointment_time), a.treatment, a.doctor_name, a.status.replace('_', ' ')]),
  );
  section(doc, 'Treatment history');
  table(
    doc,
    [
      { label: 'Date', width: 0.14 },
      { label: 'Treatment', width: 0.26 },
      { label: 'Tooth', width: 0.09 },
      { label: 'Notes', width: 0.33 },
      { label: 'Next visit', width: 0.18 },
    ],
    treatments.map((t) => [formatDate(t.treatment_date), t.treatment_name, t.tooth_number, [t.description, t.clinical_notes].filter(Boolean).join(' · '), formatDate(t.next_visit_date)]),
  );
  section(doc, 'Prescribed medicines');
  table(
    doc,
    [
      { label: 'Date', width: 0.14 },
      { label: 'Medicine', width: 0.26 },
      { label: 'Dosage', width: 0.15 },
      { label: 'Frequency', width: 0.15 },
      { label: 'Duration', width: 0.12 },
      { label: 'Instructions', width: 0.18 },
    ],
    medications.map((m) => [formatDate(m.medication_date), m.medicine_name, m.dosage, m.frequency, m.duration, m.instructions]),
  );
  section(doc, 'Billing history');
  table(
    doc,
    [
      { label: 'Invoice', width: 0.2 },
      { label: 'Date', width: 0.16 },
      { label: 'Total', width: 0.18, align: 'right' },
      { label: 'Paid', width: 0.18, align: 'right' },
      { label: 'Balance', width: 0.16, align: 'right' },
      { label: 'Status', width: 0.12 },
    ],
    invoices.map((i) => [i.invoice_number, formatDate(i.invoice_date), rs(i.total), rs(i.amount_paid), rs(Math.max(0, i.total - i.amount_paid)), i.status]),
  );
  section(doc, 'Payment history');
  table(
    doc,
    [
      { label: 'Receipt', width: 0.2 },
      { label: 'Date', width: 0.24 },
      { label: 'Method', width: 0.16 },
      { label: 'Invoice', width: 0.16 },
      { label: 'Amount', width: 0.14, align: 'right' },
      { label: 'Status', width: 0.1 },
    ],
    payments.map((y) => [y.receipt_number, istDateTime(y.paid_at), methodLabel(y.method), y.invoice_number || 'Advance', rs(y.amount), y.status]),
  );
  if (p.notes) {
    section(doc, 'Additional notes');
    doc.fillColor(INK).font('Helvetica').fontSize(9).text(p.notes, { width: W });
  }
  footer(doc, `${clinic.name} · Confidential patient record`);
  doc.end();
}

export async function outstandingStatementPdf(res, rows, { patient } = {}, download) {
  const doc = start(res, `outstanding-statement-${today()}.pdf`, download);
  const clinic = await header(doc, 'Outstanding Statement', `As on ${formatDate(today())}`);
  if (patient) {
    keyValues(doc, [
      ['Patient', patient.full_name],
      ['Patient ID', patient.patient_code],
      ['Mobile', patient.mobile],
    ], 3);
  }
  table(
    doc,
    [
      { label: 'Invoice', width: 0.14 },
      ...(patient ? [] : [{ label: 'Patient', width: 0.2 }]),
      { label: 'Invoice date', width: 0.13 },
      { label: 'Due date', width: 0.13 },
      { label: 'Total', width: patient ? 0.2 : 0.13, align: 'right' },
      { label: 'Paid', width: patient ? 0.2 : 0.13, align: 'right' },
      { label: 'Balance', width: patient ? 0.2 : 0.14, align: 'right' },
    ],
    rows.map((r) => [
      r.invoice_number,
      ...(patient ? [] : [`${r.patient_name}\n${r.patient_code} · ${r.mobile}`]),
      formatDate(r.invoice_date),
      formatDate(r.due_date),
      rs(r.total),
      rs(r.amount_paid),
      rs(r.total - r.amount_paid),
    ]),
    { emptyText: 'No outstanding balances.' },
  );
  const sum = rows.reduce((s, r) => s + (r.total - r.amount_paid), 0);
  totals(doc, [['Total outstanding', rs(sum), true]]);
  footer(doc, `${clinic.name} · ${clinic.phoneDisplay}`);
  doc.end();
}
