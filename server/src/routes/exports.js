import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { pool, query } from '../db.js';
import { HttpError } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { logAudit } from '../audit.js';

// Feature 5: CSV / PDF export of requests and orders.
//   GET /api/admin/export/requests?format=csv|pdf&status=&from=YYYY-MM-DD&to=YYYY-MM-DD
//   GET /api/admin/export/orders?format=csv|pdf&status=&from=&to=
// Same department scoping as the review tables, but ALL matching rows (no pagination).

const router = Router();
router.use(requireAuth, requireAdmin);

const MAX_ROWS = 10000;

// ---------- parsing the filters ----------

function parseFilters(q, allowedStatuses) {
  const format = String(q.format ?? 'csv').toLowerCase();
  if (!['csv', 'pdf'].includes(format)) throw new HttpError(400, 'Format must be csv or pdf.');

  const status = String(q.status ?? '').trim();
  if (status && !allowedStatuses.includes(status)) throw new HttpError(400, 'Invalid status.');

  const day = (value, label) => {
    const v = String(value ?? '').trim();
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new HttpError(400, `${label} must be a date like 2026-07-19.`);
    return v;
  };
  const from = day(q.from, 'From');
  const to = day(q.to, 'To');
  if (from && to && from > to) throw new HttpError(400, 'From date must not be after the To date.');
  return { format, status: status || null, from, to };
}

// ---------- CSV ----------

// Cells that start with = + - @ can run as formulas when opened in Excel. Defuse text cells (not numbers).
function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function sendCsv(res, filename, columns, rows) {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(c.csv ? c.csv(r) : r[c.key])).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n') + '\r\n'); // BOM so Excel reads UTF-8 correctly
}

// ---------- PDF ----------

const fmtDateTime = (d) => new Date(d).toISOString().replace('T', ' ').slice(0, 19);
// The built-in PDF font has no peso sign, so the PDF prints "PHP".
const php = (n) => 'PHP ' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function sendPdf(res, filename, title, subtitle, columns, rows) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
  doc.pipe(res);

  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const totalWeight = columns.reduce((s, c) => s + c.width, 0);
  const widths = columns.map((c) => (c.width / totalWeight) * usable);
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const ROW_H = 18;

  const drawRow = (cells, y, { header = false, shade = false } = {}) => {
    if (header) doc.rect(left, y - 3, usable, ROW_H).fill('#1e3a5f');
    else if (shade) doc.rect(left, y - 3, usable, ROW_H).fill('#eef3f8');
    doc.fillColor(header ? '#ffffff' : '#000000').font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    let x = left;
    cells.forEach((text, i) => {
      doc.text(String(text ?? ''), x + 4, y, { width: widths[i] - 8, height: ROW_H - 6, ellipsis: true, lineBreak: false });
      x += widths[i];
    });
  };

  doc.fillColor('#1e3a5f').font('Helvetica-Bold').fontSize(16).text(title, left, doc.page.margins.top);
  doc.fillColor('#555555').font('Helvetica').fontSize(9).text(subtitle);
  doc.moveDown(0.8);

  let y = doc.y;
  const header = columns.map((c) => c.header);
  drawRow(header, y, { header: true });
  y += ROW_H;

  rows.forEach((r, idx) => {
    if (y + ROW_H > bottom()) {
      doc.addPage();
      y = doc.page.margins.top;
      drawRow(header, y, { header: true });
      y += ROW_H;
    }
    drawRow(columns.map((c) => (c.pdf ? c.pdf(r) : r[c.key])), y, { shade: idx % 2 === 1 });
    y += ROW_H;
  });
  if (rows.length === 0) {
    doc.fillColor('#555555').font('Helvetica-Oblique').fontSize(10).text('No rows match these filters.', left, y + 4);
  }
  doc.end();
}

// ---------- shared plumbing ----------

function describeFilters(f) {
  const parts = [];
  if (f.status) parts.push(`status: ${f.status}`);
  if (f.from) parts.push(`from ${f.from}`);
  if (f.to) parts.push(`to ${f.to}`);
  return parts.length ? parts.join(', ') : 'no filters';
}

async function runExport({ req, res, kind, f, rows, columns, title, entityType }) {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `supplify-${kind}-${stamp}`;
  await logAudit(pool, req.user, {
    action: `export.${kind}`,
    entityType: 'export',
    details: { format: f.format, rows: rows.length, status: f.status, from: f.from, to: f.to, truncated: rows.length >= MAX_ROWS },
  });
  if (f.format === 'csv') return sendCsv(res, filename, columns, rows);
  const subtitle = `Department ${req.user.department_id}  |  ${describeFilters(f)}  |  ${rows.length} row(s)  |  generated ${fmtDateTime(new Date())} by ${req.user.username}`;
  return sendPdf(res, filename, title, subtitle, columns, rows);
}

// ---------- requests ----------

const REQUEST_COLUMNS = [
  { header: 'Req. #', key: 'request_id', width: 7 },
  { header: 'Date', key: 'request_date', width: 15, csv: (r) => fmtDateTime(r.request_date), pdf: (r) => fmtDateTime(r.request_date) },
  { header: 'Department', key: 'department_name', width: 10 },
  { header: 'Requested by', key: 'requested_by', width: 12 },
  { header: 'Item', key: 'item_name', width: 22 },
  { header: 'Qty', key: 'quantity_requested', width: 5 },
  { header: 'Unit price', key: 'unit_price', width: 10, pdf: (r) => php(r.unit_price) },
  { header: 'Total', key: 'total', width: 11, pdf: (r) => php(r.total) },
  { header: 'Status', key: 'status', width: 9 },
  { header: 'Decided by', key: 'decided_by', width: 12 },
];

router.get('/requests', async (req, res) => {
  const f = parseFilters(req.query, ['Pending', 'Approved', 'Rejected']);
  const { rows } = await query(
    `select r.request_id, r.request_date, d.department_name, u.username as requested_by,
            i.item_name, r.quantity_requested, i.unit_price,
            i.unit_price * r.quantity_requested as total, r.status, a.username as decided_by
     from requests r
     join item_catalog i on i.item_id = r.item_id
     join department d on d.department_id = r.department_id
     left join users u on u.user_id = r.user_id
     left join users a on a.user_id = r.approved_by
     where r.department_id = $1
       and ($2::text is null or r.status::text = $2)
       and ($3::date is null or r.request_date >= $3::date)
       and ($4::date is null or r.request_date < $4::date + 1)
     order by r.request_date desc, r.request_id desc
     limit ${MAX_ROWS}`,
    [req.user.department_id, f.status, f.from, f.to]
  );
  await runExport({ req, res, kind: 'requests', f, rows, columns: REQUEST_COLUMNS, title: 'Supply requests' });
});

// ---------- orders ----------

const ORDER_COLUMNS = [
  { header: 'Order #', key: 'order_id', width: 7 },
  { header: 'Date', key: 'order_date', width: 15, csv: (r) => fmtDateTime(r.order_date), pdf: (r) => fmtDateTime(r.order_date) },
  { header: 'Item', key: 'item_name', width: 24 },
  { header: 'Supplier', key: 'vendor_name', width: 18 },
  { header: 'Qty', key: 'quantity_ordered', width: 6 },
  { header: 'Total cost', key: 'total_cost', width: 12, pdf: (r) => php(r.total_cost) },
  { header: 'Status', key: 'delivery_status', width: 10 },
];

router.get('/orders', async (req, res) => {
  const f = parseFilters(req.query, ['Pending', 'Delivered', 'Rejected']);
  const { rows } = await query(
    `select o.order_id, o.order_date, i.item_name, v.vendor_name,
            o.quantity_ordered, o.total_cost, o.delivery_status
     from orders o
     join item_catalog i on i.item_id = o.item_id
     join vendor v on v.vendor_id = o.vendor_id
     where o.department_id = $1
       and ($2::text is null or o.delivery_status::text = $2)
       and ($3::date is null or o.order_date >= $3::date)
       and ($4::date is null or o.order_date < $4::date + 1)
     order by o.order_date desc, o.order_id desc
     limit ${MAX_ROWS}`,
    [req.user.department_id, f.status, f.from, f.to]
  );
  await runExport({ req, res, kind: 'orders', f, rows, columns: ORDER_COLUMNS, title: 'Stock orders' });
});

export default router;
