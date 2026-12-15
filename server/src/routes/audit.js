import { Router } from 'express';
import { query } from '../db.js';
import { PAGE_SIZE, paginate, toInt } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireAdmin);

// GET /api/admin/audit?page=&entity_type=&action=&actor=
// Same department scoping as the rest of /api/admin: you see what happened in your department.
router.get('/', async (req, res) => {
  const entityType = String(req.query.entity_type ?? '').trim();
  const action = String(req.query.action ?? '').trim();
  const actor = String(req.query.actor ?? '').trim();
  const params = [req.user.department_id, entityType, action, `%${actor}%`];

  const where = `where department_id = $1
    and ($2::text = '' or entity_type = $2)
    and ($3::text = '' or action = $3)
    and ($4::text = '%%' or actor_username ilike $4)`;

  const { rows: [{ total }] } = await query(`select count(*) as total from audit_log ${where}`, params);
  const { page, totalPages, offset } = paginate(total, toInt(req.query.page, 1));

  const { rows } = await query(
    `select audit_id, created_at, actor_user_id, actor_username, action, entity_type, entity_id, details
     from audit_log ${where}
     order by created_at desc, audit_id desc
     limit ${PAGE_SIZE} offset $5`,
    [...params, offset]
  );
  res.json({ rows, page, total_pages: totalPages, total });
});

export default router;
