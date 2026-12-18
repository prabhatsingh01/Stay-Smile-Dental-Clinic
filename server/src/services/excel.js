import ExcelJS from 'exceljs';

const TEAL = 'FF0F766E';
const toDate = (v) => {
  if (!v) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : new Date(s);
};

function addSheet(wb, { title, subtitle, columns, rows, totals }) {
  const ws = wb.addWorksheet(title.slice(0, 31).replace(/[\\/*?:[\]]/g, ''), { views: [{ state: 'frozen', ySplit: 3 }] });
  ws.columns = columns.map((c) => ({ key: c.key, width: c.width || 16 }));
  ws.mergeCells(1, 1, 1, columns.length);
  ws.getCell(1, 1).value = `Stay Smile Dental Care · ${title}`;
  ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: TEAL } };
  ws.mergeCells(2, 1, 2, columns.length);
  ws.getCell(2, 1).value = subtitle || '';
  ws.getCell(2, 1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
  const head = ws.getRow(3);
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  head.height = 22;
  for (const r of rows) {
    const row = ws.addRow(
      Object.fromEntries(
        columns.map((c) => {
          let v = typeof c.value === 'function' ? c.value(r) : r[c.key];
          if (c.type === 'date') v = toDate(v);
          if (c.type === 'datetime') v = v ? toDate(v) : null;
          if (c.type === 'money' || c.type === 'number') v = v == null || v === '' ? null : Number(v);
          return [c.key, v ?? ''];
        }),
      ),
    );
    columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      if (c.type === 'date') cell.numFmt = 'dd-mmm-yyyy';
      if (c.type === 'datetime') cell.numFmt = 'dd-mmm-yyyy hh:mm';
      if (c.type === 'money') cell.numFmt = '"₹"#,##0.00';
      if (c.type === 'percent') cell.numFmt = '0.0"%"';
    });
  }
  if (totals) {
    const row = ws.addRow(Object.fromEntries(columns.map((c) => [c.key, totals[c.key] ?? ''])));
    row.font = { bold: true };
    columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
      if (c.type === 'money') cell.numFmt = '"₹"#,##0.00';
    });
  }
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: columns.length } };
  return ws;
}

/** Sends one or more sheets as an .xlsx download. */
export async function sendWorkbook(res, filename, sheets) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Stay Smile Dental Care';
  wb.created = new Date();
  for (const s of sheets) addSheet(wb, s);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  await wb.xlsx.write(res);
  res.end();
}
