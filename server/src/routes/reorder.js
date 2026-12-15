import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { HttpError, getStockStatus, requirePositiveInt, round2 } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { logAudit } from '../audit.js';

// Feature 6: reorder suggestions.
//   GET  /api/admin/reorder/suggestions
//   POST /api/admin/reorder/place   body: { items: [{ item_id, quantity? }] }
//
// An item is suggested when it is active, has a reorder level above 0, is not broken/expired,
// and quantity_in_stock <= reorderlvl (exactly the "Low Stock" / "Out of Stock" statuses of
// getStockStatus). It is computed from live stock every time, so it never goes stale and
// no approval/delivery/edit code has to remember to update it.
//
// Suggested quantity = enough to bring stock back up to TARGET_MULTIPLIER x reorder level.

const router = Router();
router.use(requireAuth, requireAdmin);

const TARGET_MULTIPLIER = 2;
const MAX_ITEMS_PER_BATCH = 50;

// `db` is the pool or a transaction client. `itemIds` (optional) limits the check to those items.
async function loadSuggestions(db, itemIds = null) {
  const { rows } = await db.query(
    `select i.item_id, i.item_name, i.category, i.unit_price, i.reorderlvl, i.vendor_id, v.vendor_name,
            inv.quantity_in_stock, inv.last_updated, inv.shelf_life_days, inv.condition_status,
            coalesce(p.pending_qty, 0) as pending_qty
     from item_catalog i
     join inventory inv on inv.item_id = i.item_id
     join vendor v on v.vendor_id = i.vendor_id
     left join (
       select item_id, sum(quantity_ordered) as pending_qty
       from orders where delivery_status = 'Pending' group by item_id
     ) p on p.item_id = i.item_id
     where i.status = 'active'
       and i.reorderlvl > 0
       and inv.quantity_in_stock <= i.reorderlvl
       and ($1::int[] is null or i.item_id = any($1))
     order by inv.quantity_in_stock::numeric / i.reorderlvl asc, i.item_name`,
    [itemIds]
  );
  return rows
    .map((r) => ({ ...r, status: getStockStatus(r) }))
    .filter((r) => r.status === 'Low Stock' || r.status === 'Out of Stock')
    .map((r) => {
      const suggested = Math.max(r.reorderlvl * TARGET_MULTIPLIER - r.quantity_in_stock, 1);
      return {
        ...r,
        suggested_qty: suggested,
        estimated_cost: round2(r.unit_price * suggested),
        has_pending_order: r.pending_qty > 0, // an order is already on its way: don't double-order
      };
    });
}

router.get('/suggestions', async (req, res) => {
  const items = await loadSuggestions({ query });
  const { rows: [dept] } = await query('select remaining_budget from department where department_id = $1', [req.user.department_id]);
  res.json({
    items,
    remaining_budget: dept.remaining_budget,
    target_multiplier: TARGET_MULTIPLIER,
  });
});

router.post('/place', async (req, res) => {
  const wanted = req.body.items;
  if (!Array.isArray(wanted) || wanted.length === 0) throw new HttpError(400, 'Choose at least one item to order.');
  if (wanted.length > MAX_ITEMS_PER_BATCH) throw new HttpError(400, `You can order at most ${MAX_ITEMS_PER_BATCH} items at once.`);

  const picks = new Map(); // item_id -> quantity override (or null)
  for (const w of wanted) {
    const id = requirePositiveInt(w?.item_id, 'Item');
    if (picks.has(id)) throw new HttpError(400, 'The same item was chosen twice.');
    picks.set(id, w.quantity === undefined || w.quantity === '' || w.quantity === null ? null : requirePositiveInt(w.quantity, 'Quantity'));
  }
  const dept = req.user.department_id;

  const result = await withTransaction(async (db) => {
    // Lock the department row so two admins can't both spend the same budget
    const { rows: [d] } = await db.query('select remaining_budget from department where department_id = $1 for update', [dept]);

    const found = await loadSuggestions(db, [...picks.keys()]);
    const byId = new Map(found.map((s) => [s.item_id, s]));

    const lines = [];
    for (const [id, override] of picks) {
      const s = byId.get(id);
      if (!s) throw new HttpError(409, `Item ${id} no longer needs reordering.`);
      if (s.has_pending_order) throw new HttpError(409, `${s.item_name} already has a pending order.`);
      const qty = override ?? s.suggested_qty;
      lines.push({ s, qty, total: round2(s.unit_price * qty) });
    }

    const grand = round2(lines.reduce((sum, l) => sum + l.total, 0));
    if (d.remaining_budget < grand) throw new HttpError(409, 'Not enough budget to place these orders.');

    const orderIds = [];
    for (const { s, qty, total } of lines) {
      const { rows: [created] } = await db.query(
        `insert into orders (vendor_id, item_id, quantity_ordered, total_cost, department_id)
         values ($1, $2, $3, $4, $5) returning order_id`,
        [s.vendor_id, s.item_id, qty, total, dept]
      );
      orderIds.push(created.order_id);
      await logAudit(db, req.user, {
        action: 'order.created',
        entityType: 'order',
        entityId: created.order_id,
        details: {
          source: 'reorder_suggestion', item_id: s.item_id, item_name: s.item_name,
          quantity: qty, total_cost: total, stock_at_order: s.quantity_in_stock, reorderlvl: s.reorderlvl,
        },
      });
    }
    return { order_ids: orderIds, total_cost: grand };
  });
  res.status(201).json(result);
});

export default router;
