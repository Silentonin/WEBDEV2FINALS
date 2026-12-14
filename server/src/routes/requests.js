import { Router } from 'express';
import { query } from '../db.js';
import { HttpError, PAGE_SIZE, paginate, toInt, getStockStatus, requirePositiveInt } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// GET /api/requests/items - everything the request form needs (React groups it by category)
router.get('/items', async (req, res) => {
  const { rows } = await query(
    `select i.item_id, i.item_name, i.category, i.unit_price, i.reorderlvl, v.vendor_name,
            inv.quantity_in_stock, inv.last_updated, inv.shelf_life_days, inv.condition_status
     from item_catalog i
     join inventory inv on inv.item_id = i.item_id
     join vendor v on v.vendor_id = i.vendor_id
     where i.status <> 'inactive'
     order by i.category, i.item_name`
  );
  res.json({ items: rows.map((r) => ({ ...r, status: getStockStatus(r) })) });
});

// GET /api/requests?page=  - requests of MY department (same as your PHP history/recent tables)
router.get('/', async (req, res) => {
  const { department_id, user_id } = req.user;
  const { rows: [{ total }] } = await query(
    'select count(*) as total from requests where department_id = $1',
    [department_id]
  );
  const { page, totalPages, offset } = paginate(total, toInt(req.query.page, 1));

  const { rows } = await query(
    `select r.request_id, r.quantity_requested, r.request_date, r.status,
            i.item_name, i.unit_price, u.username,
            coalesce(r.status = 'Pending' and r.user_id = $2
                     and r.created_at > now() - interval '1 hour', false) as can_edit
     from requests r
     join item_catalog i on i.item_id = r.item_id
     left join users u on u.user_id = r.user_id
     where r.department_id = $1
     order by r.request_date desc, r.request_id desc
     limit ${PAGE_SIZE} offset $3`,
    [department_id, user_id, offset]
  );
  res.json({ rows, page, total_pages: totalPages });
});

// POST /api/requests  body: { item_id, quantity }
router.post('/', async (req, res) => {
  const itemId = requirePositiveInt(req.body.item_id, 'Item');
  const qty = requirePositiveInt(req.body.quantity, 'Quantity');
  const { department_id, user_id } = req.user;

  const { rows: [item] } = await query(
    `select i.unit_price, i.status as item_status, i.reorderlvl,
            inv.quantity_in_stock, inv.last_updated, inv.shelf_life_days, inv.condition_status
     from item_catalog i join inventory inv on inv.item_id = i.item_id
     where i.item_id = $1`,
    [itemId]
  );
  if (!item || item.item_status === 'inactive') throw new HttpError(404, 'Item not found.');

  const status = getStockStatus(item);
  if (status === 'Broken' || status === 'Expired') throw new HttpError(409, 'This item is unavailable (broken or expired).');
  if (qty > item.quantity_in_stock) throw new HttpError(409, `Only ${item.quantity_in_stock} unit(s) in stock.`);

  const { rows: [dept] } = await query('select remaining_budget from department where department_id = $1', [department_id]);
  if (dept.remaining_budget < item.unit_price * qty) throw new HttpError(409, 'Not enough budget.');

  const { rows: [created] } = await query(
    `insert into requests (department_id, user_id, item_id, quantity_requested)
     values ($1, $2, $3, $4) returning request_id`,
    [department_id, user_id, itemId, qty]
  );
  res.status(201).json({ request_id: created.request_id });
});

// Shared rule for edit + delete: my own request, still Pending, created less than 1 hour ago.
async function loadEditableRequest(id, user) {
  const { rows: [r] } = await query(
    `select request_id, item_id, status, (created_at > now() - interval '1 hour') as within_hour
     from requests
     where request_id = $1 and department_id = $2 and user_id = $3`,
    [id, user.department_id, user.user_id]
  );
  if (!r) throw new HttpError(404, 'Request not found.');
  if (r.status !== 'Pending') throw new HttpError(409, 'Only pending requests can be changed.');
  if (!r.within_hour) throw new HttpError(409, 'Requests can only be changed within 1 hour of creation.');
  return r;
}

// PATCH /api/requests/:id  body: { quantity }
router.patch('/:id', async (req, res) => {
  const id = requirePositiveInt(req.params.id, 'Request id');
  const qty = requirePositiveInt(req.body.quantity, 'Quantity');
  const r = await loadEditableRequest(id, req.user);

  const { rows: [inv] } = await query('select quantity_in_stock from inventory where item_id = $1', [r.item_id]);
  if (qty > inv.quantity_in_stock) throw new HttpError(409, `Only ${inv.quantity_in_stock} unit(s) in stock.`);

  await query('update requests set quantity_requested = $1, updated_at = now() where request_id = $2', [qty, id]);
  res.json({ message: 'Request updated.' });
});

// DELETE /api/requests/:id
router.delete('/:id', async (req, res) => {
  const id = requirePositiveInt(req.params.id, 'Request id');
  await loadEditableRequest(id, req.user);
  await query('delete from requests where request_id = $1', [id]);
  res.json({ message: 'Request deleted.' });
});

export default router;
