export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const PAGE_SIZE = 10;

export const toInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
};

export const round2 = (n) => Math.round(n * 100) / 100;

export function requirePositiveInt(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) {
    throw new HttpError(400, `${label} must be a whole number of at least 1.`);
  }
  return n;
}

// Same job as your PHP $total_pages / $offset math.
export function paginate(totalCount, requestedPage) {
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  return { page, totalPages, offset: (page - 1) * PAGE_SIZE };
}

// Port of the status logic in inventory.php / request.php
export function getStockStatus(row) {
  if (row.condition_status === 'Broken') return 'Broken';
  if (row.condition_status === 'Expired') return 'Expired';
  if (row.shelf_life_days > 0 && row.last_updated) {
    const expiresAt = new Date(row.last_updated).getTime() + row.shelf_life_days * 86400000;
    if (expiresAt < Date.now()) return 'Expired';
  }
  if (row.quantity_in_stock === 0) return 'Out of Stock';
  if (row.quantity_in_stock <= row.reorderlvl) return 'Low Stock';
  return 'In Stock';
}
