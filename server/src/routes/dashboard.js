import { Router } from 'express';
import { query } from '../db.js';
import { HttpError } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// GET /api/dashboard/summary - welcome banner + department budget card
router.get('/summary', async (req, res) => {
  const { rows: [s] } = await query(
    `select u.username, u.role, d.department_name, d.allocated_budget, d.remaining_budget
     from users u join department d on d.department_id = u.department_id
     where u.user_id = $1`,
    [req.user.user_id]
  );
  if (!s) throw new HttpError(401, 'Account no longer exists.');
  const used = s.allocated_budget - s.remaining_budget;
  res.json({
    ...s,
    used_budget: used,
    percent_used: s.allocated_budget > 0 ? (used / s.allocated_budget) * 100 : 0,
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
