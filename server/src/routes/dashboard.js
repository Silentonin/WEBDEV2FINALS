import { Router } from 'express';
import { query } from '../db.js';
import { HttpError, PAGE_SIZE, paginate, round2, toInt } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// GET /api/dashboard/summary - welcome banner + department budget card
// Add ?stats=1 to also get the numbers for the dashboard tiles (one request instead of two).
router.get('/summary', async (req, res) => {
  const { rows: [s] } = await query(
    `select u.username, u.role, d.department_name, d.allocated_budget, d.remaining_budget
     from users u join department d on d.department_id = u.department_id
     where u.user_id = $1`,
    [req.user.user_id]
  );
  if (!s) throw new HttpError(401, 'Account no longer exists.');
  const used = s.allocated_budget - s.remaining_budget;
  const summary = {
    ...s,
    used_budget: used,
    percent_used: s.allocated_budget > 0 ? (used / s.allocated_budget) * 100 : 0,
  };

  if (req.query.stats === '1') {
    const { rows: [r] } = await query(
      `select count(*) as total,
              count(*) filter (where status = 'Pending') as pending,
              count(*) filter (where status = 'Approved'
                               and date_trunc('month', request_date) = date_trunc('month', now())) as approved_month,
              count(*) filter (where user_id = $2) as mine
       from requests
       where department_id = $1`,
      [req.user.department_id, req.user.user_id]
    );
    summary.stats = { total: r.total, pending: r.pending, approved_month: r.approved_month, mine: r.mine };

    if (req.user.role === 'Admin') {
      // same rule as GET /api/inventory/low-stock
      const { rows: [low] } = await query(
        `select count(*) as n
         from item_catalog i join inventory inv on inv.item_id = i.item_id
         where i.status = 'active'
           and inv.quantity_in_stock <= i.reorderlvl * 1.5
           and (inv.condition_status is null or inv.condition_status = 'Good')`
      );
      summary.stats.low_stock = low.n;
    }
  }
  res.json(summary);
});

// GET /api/dashboard/recent-requests?page=1&status=Pending - the "Recent Requests" table (my department)
router.get('/recent-requests', async (req, res) => {
  const status = ['Pending', 'Approved', 'Rejected'].includes(req.query.status) ? req.query.status : ''; // '' = all
  const dept = req.user.department_id;

  const { rows: [{ total }] } = await query(
    `select count(*) as total from requests
     where department_id = $1 and ($2::text = '' or status::text = $2)`,
    [dept, status]
  );
  const { page, totalPages, offset } = paginate(total, toInt(req.query.page, 1));

  const { rows } = await query(
    `select r.request_id, r.quantity_requested, r.request_date, r.status, i.item_name, i.unit_price
     from requests r
     join item_catalog i on i.item_id = r.item_id
     where r.department_id = $1 and ($2::text = '' or r.status::text = $2)
     order by r.request_date desc, r.request_id desc
     limit ${PAGE_SIZE} offset $3`,
    [dept, status, offset]
  );
  res.json({ rows, page, total_pages: totalPages, total });
});

// GET /api/dashboard/commitments - pending stock orders projected against the current budget.
// Requests do not reserve or deduct budget; only Delivered orders deduct the budget.
router.get('/commitments', async (req, res) => {
  // One statement, so the budget and the pending list always come from the same moment
  const { rows: [d] } = await query(
    `select d.remaining_budget,
       coalesce((select json_agg(c order by c.created, c.kind, c.id) from (
         select 'request' as kind, r.request_id as id, r.request_date as created, i.item_name,
                r.quantity_requested as quantity, i.unit_price * r.quantity_requested as cost, u.username as party
         from requests r
         join item_catalog i on i.item_id = r.item_id
         left join users u on u.user_id = r.user_id
         where r.department_id = d.department_id and r.status = 'Pending'
         union all
         select 'order' as kind, o.order_id as id, o.order_date as created, i.item_name,
                o.quantity_ordered as quantity, o.total_cost as cost, v.vendor_name as party
         from orders o
         join item_catalog i on i.item_id = o.item_id
         join vendor v on v.vendor_id = o.vendor_id
         where o.department_id = d.department_id and o.delivery_status = 'Pending'
       ) c), '[]') as items
     from department d where d.department_id = $1`,
    [req.user.department_id]
  );
  if (!d) throw new HttpError(404, 'Department not found.');

  const totals = { request: 0, order: 0 };
  let balance = d.remaining_budget;
  const items = d.items.map((c) => {
    totals[c.kind] = round2(totals[c.kind] + c.cost);
    if (c.kind === 'order') balance = round2(balance - c.cost);
    return { ...c, balance_after: balance };
  });

  res.json({
    remaining_budget: d.remaining_budget,
    pending_requests: totals.request,
    pending_orders: totals.order,
    available_budget: balance,
    // Order details are admin-only (like /api/admin/orders); everyone still sees the total
    items: req.user.role === 'Admin' ? items : items.filter((c) => c.kind === 'request'),
  });
});

// GET /api/dashboard/top-items (admin) - the stacked Weekly / Monthly / Yearly chart
router.get('/top-items', requireAdmin, async (req, res) => {
  const { rows } = await query(
    `select i.item_name,
            coalesce(sum(r.quantity_requested) filter (where date_trunc('week',  r.request_date) = date_trunc('week',  now())), 0) as week_qty,
            coalesce(sum(r.quantity_requested) filter (where date_trunc('month', r.request_date) = date_trunc('month', now())), 0) as month_qty,
            coalesce(sum(r.quantity_requested), 0) as year_qty
     from requests r
     join item_catalog i on i.item_id = r.item_id
     where r.department_id = $1 and r.request_date >= date_trunc('year', now())
     group by i.item_id, i.item_name
     order by year_qty desc
     limit 8`,
    [req.user.department_id]
  );
  // Make the three bars not overlap, exactly like your PHP did
  res.json({
    labels: rows.map((r) => r.item_name),
    weekly: rows.map((r) => r.week_qty),
    monthly: rows.map((r) => Math.max(r.month_qty - r.week_qty, 0)),
    yearly: rows.map((r) => Math.max(r.year_qty - r.month_qty, 0)),
  });
});

export default router;
