import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { HttpError, PAGE_SIZE, paginate, toInt, getStockStatus, requirePositiveInt } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { logAudit, diffFields } from '../audit.js';

const router = Router();
router.use(requireAuth);

const CATEGORIES = ['Stationery', 'Electronics', 'Furniture'];

const FROM_WHERE = `
  from inventory inv
  join item_catalog i on i.item_id = inv.item_id
  where i.status <> 'inactive'
    and ($1::text = '' or i.item_name ilike $2 or i.category::text ilike $2 or inv.storage_loc ilike $2)
    and ($3::text = '' or i.category::text = $3)`;

// GET /api/inventory?search=&category=&page=
router.get('/', async (req, res) => {
  const search = String(req.query.search ?? '').trim();
  const category = String(req.query.category ?? '').trim();
  const params = [search, `%${search}%`, category];

  const { rows: [{ total }] } = await query(`select count(*) as total ${FROM_WHERE}`, params);
  const { page, totalPages, offset } = paginate(total, toInt(req.query.page, 1));

  const { rows } = await query(
    `select i.item_id, i.item_name, i.category, i.unit_price, i.vendor_id, i.reorderlvl,
            inv.quantity_in_stock, inv.storage_loc, inv.last_updated, inv.shelf_life_days,
            inv.expiry_date, inv.condition_status
     ${FROM_WHERE}
     order by i.item_name
     limit ${PAGE_SIZE} offset $4`,
    [...params, offset]
  );
  res.json({
    rows: rows.map((r) => ({ ...r, status: getStockStatus(r) })),
    page,
    total_pages: totalPages,
    total,
  });
});

// GET /api/inventory/low-stock  (admin) - used by the dashboard card and the inventory banner
router.get('/low-stock', requireAdmin, async (req, res) => {
  const { rows } = await query(
    `select i.item_name, i.reorderlvl, inv.quantity_in_stock
     from item_catalog i
     join inventory inv on inv.item_id = i.item_id
     where i.status = 'active'
       and inv.quantity_in_stock <= i.reorderlvl * 1.5
       and (inv.condition_status is null or inv.condition_status = 'Good')
     order by inv.quantity_in_stock::numeric / nullif(i.reorderlvl, 0) asc nulls last
     limit 10`
  );
  res.json({
    items: rows.map((r) => {
      const ceiling = r.reorderlvl > 0 ? r.reorderlvl * 1.5 : Math.max(r.quantity_in_stock, 1);
      const fill = Math.min(Math.max((r.quantity_in_stock / ceiling) * 100, 0), 100);
      return { ...r, at_risk: r.quantity_in_stock <= r.reorderlvl, fill_percent: Math.round(fill * 10) / 10 };
    }),
  });
});

function parseItemBody(b) {
  const item = {
    item_name: String(b.item_name ?? '').trim(),
    category: b.category,
    unit_price: Number(b.unit_price),
    reorderlvl: Number(b.reorderlvl),
    quantity: Number(b.quantity),
    storage_loc: String(b.storage_loc ?? '').trim(),
    vendor_id: Number(b.vendor_id),
    shelf_life_days: b.shelf_life_days === '' || b.shelf_life_days == null ? null : Number(b.shelf_life_days),
  };
  if (!item.item_name || !item.storage_loc) throw new HttpError(400, 'Item name and storage location are required.');
  if (!CATEGORIES.includes(item.category)) throw new HttpError(400, 'Invalid category.');
  if (!(item.unit_price > 0)) throw new HttpError(400, 'Unit price must be greater than 0.');
  if (!Number.isInteger(item.reorderlvl) || item.reorderlvl < 0) throw new HttpError(400, 'Invalid reorder level.');
  if (!Number.isInteger(item.quantity) || item.quantity < 0) throw new HttpError(400, 'Invalid quantity.');
  if (!Number.isInteger(item.vendor_id)) throw new HttpError(400, 'Please choose a supplier.');
  if (item.shelf_life_days !== null && (!Number.isInteger(item.shelf_life_days) || item.shelf_life_days < 0)) {
    throw new HttpError(400, 'Invalid shelf life.');
  }
  return item;
}

// POST /api/inventory  (admin) - add a new item (two tables, so one transaction)
router.post('/', requireAdmin, async (req, res) => {
  const b = parseItemBody(req.body);
  const itemId = await withTransaction(async (db) => {
    const { rows } = await db.query(
      `insert into item_catalog (item_name, category, unit_price, reorderlvl, vendor_id)
       values ($1, $2, $3, $4, $5) returning item_id`,
      [b.item_name, b.category, b.unit_price, b.reorderlvl, b.vendor_id]
    );
    await db.query(
      `insert into inventory (item_id, quantity_in_stock, storage_loc, shelf_life_days)
       values ($1, $2, $3, $4)`,
      [rows[0].item_id, b.quantity, b.storage_loc, b.shelf_life_days]
    );
    await logAudit(db, req.user, {
      action: 'item.created', entityType: 'item', entityId: rows[0].item_id,
      details: { item_name: b.item_name, category: b.category, unit_price: b.unit_price, reorderlvl: b.reorderlvl, quantity: b.quantity },
    });
    return rows[0].item_id;
  });
  res.status(201).json({ item_id: itemId });
});

// PUT /api/inventory/:itemId  (admin)
router.put('/:itemId', requireAdmin, async (req, res) => {
  const itemId = requirePositiveInt(req.params.itemId, 'Item id');
  const b = parseItemBody(req.body);
  await withTransaction(async (db) => {
    const { rows: [before] } = await db.query(
      `select i.item_name, i.category, i.unit_price, i.reorderlvl, i.vendor_id,
              inv.quantity_in_stock as quantity, inv.storage_loc, inv.shelf_life_days
       from item_catalog i join inventory inv on inv.item_id = i.item_id
       where i.item_id = $1
       for update`,
      [itemId]
    );
    const upd = await db.query(
      `update item_catalog
       set item_name = $1, category = $2, unit_price = $3, reorderlvl = $4, vendor_id = $5
       where item_id = $6`,
      [b.item_name, b.category, b.unit_price, b.reorderlvl, b.vendor_id, itemId]
    );
    if (upd.rowCount === 0) throw new HttpError(404, 'Item not found.');
    await db.query(
      `update inventory
       set quantity_in_stock = $1, storage_loc = $2, shelf_life_days = $3, last_updated = now()
       where item_id = $4`,
      [b.quantity, b.storage_loc, b.shelf_life_days, itemId]
    );
    const changes = diffFields(before, b, ['item_name', 'category', 'unit_price', 'reorderlvl', 'vendor_id', 'quantity', 'storage_loc', 'shelf_life_days']);
    if (Object.keys(changes).length > 0) {
      await logAudit(db, req.user, { action: 'item.updated', entityType: 'item', entityId: itemId, details: { item_name: b.item_name, changes } });
    }
  });
  res.json({ message: 'Item updated.' });
});

// DELETE /api/inventory/:itemId  (admin) - soft delete: hide the item, keep request/order history
router.delete('/:itemId', requireAdmin, async (req, res) => {
  const itemId = requirePositiveInt(req.params.itemId, 'Item id');
  await withTransaction(async (db) => {
    const r = await db.query(`update item_catalog set status = 'inactive' where item_id = $1 returning item_name`, [itemId]);
    if (r.rowCount === 0) throw new HttpError(404, 'Item not found.');
    await logAudit(db, req.user, { action: 'item.removed', entityType: 'item', entityId: itemId, details: { item_name: r.rows[0].item_name } });
  });
  res.json({ message: 'Item removed.' });
});

// PATCH /api/inventory/:itemId/condition  (admin)  body: { condition: 'Broken' | 'Good' }
router.patch('/:itemId/condition', requireAdmin, async (req, res) => {
  const itemId = requirePositiveInt(req.params.itemId, 'Item id');
  const { condition } = req.body;
  if (!['Broken', 'Good'].includes(condition)) throw new HttpError(400, 'Condition must be Broken or Good.');
  await withTransaction(async (db) => {
    const { rows: [before] } = await db.query(
      `select i.item_name, inv.condition_status from inventory inv join item_catalog i on i.item_id = inv.item_id
       where inv.item_id = $1 for update of inv`,
      [itemId]
    );
    const r = await db.query('update inventory set condition_status = $1 where item_id = $2', [condition, itemId]);
    if (r.rowCount === 0) throw new HttpError(404, 'Item not found.');
    if (condition === 'Good') await db.query(`update item_catalog set status = 'active' where item_id = $1`, [itemId]);
    await logAudit(db, req.user, {
      action: 'item.condition_changed', entityType: 'item', entityId: itemId,
      details: { item_name: before.item_name, from: before.condition_status, to: condition },
    });
  });
  res.json({ message: condition === 'Broken' ? 'Item marked as broken.' : 'Item restored.' });
});

export default router;
