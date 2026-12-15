import crypto from 'node:crypto';
import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { HttpError, PAGE_SIZE, paginate, toInt, round2, requirePositiveInt } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { logAudit } from '../audit.js';

const router = Router();
router.use(requireAuth, requireAdmin);

// ---------- Request review (the "Request Review" table of vendor.php) ----------

// GET /api/admin/requests?page=
router.get('/requests', async (req, res) => {
  const dept = req.user.department_id;
  const { rows: [{ total }] } = await query('select count(*) as total from requests where department_id = $1', [dept]);
  const { page, totalPages, offset } = paginate(total, toInt(req.query.page, 1));
  const { rows } = await query(
    `select r.request_id, r.quantity_requested, r.request_date, r.status,
            i.item_name, i.unit_price, d.department_name, u.username
     from requests r
     join item_catalog i on i.item_id = r.item_id
     join department d on d.department_id = r.department_id
     left join users u on u.user_id = r.user_id
     where r.department_id = $1
     order by r.request_date desc, r.request_id desc
     limit ${PAGE_SIZE} offset $2`,
    [dept, offset]
  );
  res.json({ rows, page, total_pages: totalPages });
});

// PATCH /api/admin/requests/:id/status   body: { status: 'Pending' | 'Approved' | 'Rejected' }
// Approving takes stock + budget; moving away from Approved gives them back. All or nothing.
router.patch('/requests/:id/status', async (req, res) => {
  const id = requirePositiveInt(req.params.id, 'Request id');
  const newStatus = req.body.status;
  if (!['Pending', 'Approved', 'Rejected'].includes(newStatus)) throw new HttpError(400, 'Invalid status.');
  const { department_id, user_id } = req.user;

  const outcome = await withTransaction(async (db) => {
    // "for update" locks this row so two admins can't approve the same request at the same moment
    const { rows: [r] } = await db.query(
      `select r.item_id, r.quantity_requested, r.status, i.item_name, i.unit_price * r.quantity_requested as total
       from requests r join item_catalog i on i.item_id = r.item_id
       where r.request_id = $1 and r.department_id = $2
       for update of r`,
      [id, department_id]
    );
    if (!r) throw new HttpError(404, 'Request not found in your department.');
    if (r.status === newStatus) return 'unchanged';

    if (r.status !== 'Approved' && newStatus === 'Approved') {
      // "... and quantity_in_stock >= $1" makes the check and the update ONE atomic step
      const stock = await db.query(
        `update inventory set quantity_in_stock = quantity_in_stock - $1, last_updated = now()
         where item_id = $2 and quantity_in_stock >= $1`,
        [r.quantity_requested, r.item_id]
      );
      if (stock.rowCount === 0) throw new HttpError(409, 'Insufficient stock. Please order more inventory before approving.');

      const budget = await db.query(
        `update department set remaining_budget = remaining_budget - $1
         where department_id = $2 and remaining_budget >= $1`,
        [r.total, department_id]
      );
      if (budget.rowCount === 0) throw new HttpError(409, 'Department does not have enough budget.');
    } else if (r.status === 'Approved' && newStatus !== 'Approved') {
      await db.query(
        'update inventory set quantity_in_stock = quantity_in_stock + $1, last_updated = now() where item_id = $2',
        [r.quantity_requested, r.item_id]
      );
      await db.query(
        'update department set remaining_budget = remaining_budget + $1 where department_id = $2',
        [r.total, department_id]
      );
    }

    await db.query(
      'update requests set status = $1, approved_by = $2, updated_at = now() where request_id = $3',
      [newStatus, newStatus === 'Pending' ? null : user_id, id]
    );
    await logAudit(db, req.user, {
      action: 'request.status_changed', entityType: 'request', entityId: id,
      details: { from: r.status, to: newStatus, item_id: r.item_id, item_name: r.item_name, quantity: r.quantity_requested, total: r.total },
    });
    return 'updated';
  });
  res.json({ message: outcome === 'unchanged' ? 'Request status unchanged.' : `Request status updated to ${newStatus}.` });
});

// ---------- Vendor orders (the "Order New Stock" + "Stock Orders" parts of vendor.php) ----------

// GET /api/admin/orders?page=
router.get('/orders', async (req, res) => {
  const dept = req.user.department_id;
  const { rows: [budget] } = await query('select remaining_budget from department where department_id = $1', [dept]);
  const { rows: all } = await query(
    `select o.order_id, o.quantity_ordered, o.total_cost, o.order_date, o.delivery_status,
            i.item_name, v.vendor_name
     from orders o
     join item_catalog i on i.item_id = o.item_id
     join vendor v on v.vendor_id = o.vendor_id
     where o.department_id = $1
     order by o.order_date asc, o.order_id asc`,
    [dept]
  );

  // Same "walk backwards" trick as your PHP: only Delivered orders actually moved the budget.
  let running = budget.remaining_budget;
  for (let i = all.length - 1; i >= 0; i--) {
    all[i].budget_after_order = running;
    if (all[i].delivery_status === 'Delivered') running = round2(running + all[i].total_cost);
  }

  const { page, totalPages, offset } = paginate(all.length, toInt(req.query.page, 1));
  res.json({ rows: all.slice(offset, offset + PAGE_SIZE), page, total_pages: totalPages });
});

// POST /api/admin/orders   body: { item_id, quantity }
// Supplier and price come from the DATABASE, not from the browser (your PHP trusted hidden form fields).
router.post('/orders', async (req, res) => {
  const itemId = requirePositiveInt(req.body.item_id, 'Item');
  const qty = requirePositiveInt(req.body.quantity, 'Quantity');
  const dept = req.user.department_id;

  const { rows: [item] } = await query(
    `select vendor_id, unit_price from item_catalog where item_id = $1 and status = 'active'`,
    [itemId]
  );
  if (!item) throw new HttpError(404, 'Item not found.');
  const total = round2(item.unit_price * qty);

  const { rows: [d] } = await query('select remaining_budget from department where department_id = $1', [dept]);
  if (d.remaining_budget < total) throw new HttpError(409, 'Not enough budget to place this order.');

  const orderId = await withTransaction(async (db) => {
    const { rows: [created] } = await db.query(
      `insert into orders (vendor_id, item_id, quantity_ordered, total_cost, department_id)
       values ($1, $2, $3, $4, $5) returning order_id`,
      [item.vendor_id, itemId, qty, total, dept]
    );
    await logAudit(db, req.user, {
      action: 'order.created', entityType: 'order', entityId: created.order_id,
      details: { source: 'manual', item_id: itemId, quantity: qty, total_cost: total },
    });
    return created.order_id;
  });
  res.status(201).json({ order_id: orderId });
});

// PATCH /api/admin/orders/:id/status   body: { status: 'Pending' | 'Delivered' | 'Rejected' }
router.patch('/orders/:id/status', async (req, res) => {
  const id = requirePositiveInt(req.params.id, 'Order id');
  const newStatus = req.body.status;
  if (!['Pending', 'Delivered', 'Rejected'].includes(newStatus)) throw new HttpError(400, 'Invalid status.');
  const dept = req.user.department_id;

  const outcome = await withTransaction(async (db) => {
    const { rows: [o] } = await db.query(
      `select item_id, quantity_ordered, total_cost, delivery_status
       from orders where order_id = $1 and department_id = $2
       for update`,
      [id, dept]
    );
    if (!o) throw new HttpError(404, 'Order not found in your department.');
    if (o.delivery_status === newStatus) return 'unchanged';

    if (o.delivery_status !== 'Delivered' && newStatus === 'Delivered') {
      const budget = await db.query(
        `update department set remaining_budget = remaining_budget - $1
         where department_id = $2 and remaining_budget >= $1`,
        [o.total_cost, dept]
      );
      if (budget.rowCount === 0) throw new HttpError(409, 'Not enough budget for this delivery.');
      await db.query(
        'update inventory set quantity_in_stock = quantity_in_stock + $1, last_updated = now() where item_id = $2',
        [o.quantity_ordered, o.item_id]
      );
    } else if (o.delivery_status === 'Delivered' && newStatus !== 'Delivered') {
      const stock = await db.query(
        `update inventory set quantity_in_stock = quantity_in_stock - $1, last_updated = now()
         where item_id = $2 and quantity_in_stock >= $1`,
        [o.quantity_ordered, o.item_id]
      );
      if (stock.rowCount === 0) throw new HttpError(409, 'Cannot undo this delivery: that stock has already been used.');
      await db.query(
        'update department set remaining_budget = remaining_budget + $1 where department_id = $2',
        [o.total_cost, dept]
      );
    }

    await db.query('update orders set delivery_status = $1 where order_id = $2', [newStatus, id]);
    await logAudit(db, req.user, {
      action: 'order.status_changed', entityType: 'order', entityId: id,
      details: { from: o.delivery_status, to: newStatus, item_id: o.item_id, quantity: o.quantity_ordered, total_cost: o.total_cost },
    });
    return 'updated';
  });
  res.json({ message: outcome === 'unchanged' ? 'Order status unchanged.' : 'Order status updated.' });
});

// ---------- Department join code (what new employees type at signup) ----------

// GET /api/admin/join-code
router.get('/join-code', async (req, res) => {
  const { rows: [d] } = await query('select join_code from department where department_id = $1', [req.user.department_id]);
  res.json({ join_code: d.join_code });
});

// POST /api/admin/join-code/regenerate - the old code stops working immediately. Existing accounts are not affected.
router.post('/join-code/regenerate', async (req, res) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const hex = crypto.randomBytes(4).toString('hex').toUpperCase();
    const code = `${hex.slice(0, 4)}-${hex.slice(4)}`;
    try {
      await query('update department set join_code = $1 where department_id = $2', [code, req.user.department_id]);
      // The code itself is a secret, so the log only records that it was regenerated
      await logAudit({ query }, req.user, { action: 'department.join_code_regenerated', entityType: 'department', entityId: req.user.department_id });
      return res.json({ join_code: code });
    } catch (err) {
      if (err.code !== '23505') throw err; // 23505 = that code already exists, so try another
    }
  }
  throw new HttpError(500, 'Could not generate a new code. Please try again.');
});

export default router;
