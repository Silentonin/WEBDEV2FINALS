export const peso = (n) =>
  '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// 2026-07-19 12:14:39 (the same style the PHP pages printed)
export const fmtDate = (d) => {
  const x = new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())} ${p(x.getHours())}:${p(x.getMinutes())}:${p(x.getSeconds())}`;
};

export const fmtDay = (d) => String(d).slice(0, 10);

// Expiry date calculated from shelf life, shown only when the item has no stored expiry_date
export function computedExpiry(row) {
  if (row.expiry_date || !(row.shelf_life_days > 0) || row.status === 'Expired' || row.status === 'Broken') return null;
  return new Date(new Date(row.last_updated).getTime() + row.shelf_life_days * 86400000).toISOString().slice(0, 10);
}
