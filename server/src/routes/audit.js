import { Router } from 'express';
import { query } from '../db.js';
import { PAGE_SIZE, paginate, toInt } from '../utils.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireAdmin);

// GET /api/admin/audit?page=&entity_type=&action=&actor=&department_id=
// The log is SYSTEM-WIDE on purpose: the inventory is shared by every department, so any admin
// has to be able to see which admin (from which department) changed what. `department_id` is an
// optional filter; leave it out to see everyone.
router.get('/', async (req, res) => {
  const entityType = String(req.query.entity_type ?? '').trim();
  const action = String(req.query.action ?? '').trim();
  const actor = String(req.query.actor ?? '').trim();
  const departmentId = toInt(req.query.department_id, 0); // 0 = all departments
  const params = [entityType, action, `%${actor}%`, departmentId];

  const where = `where ($1::text = '' or a.entity_type = $1)
    and ($2::text = '' or a.action = $2)
    and ($3::text = '%%' or a.actor_username ilike $3)
    and ($4::int = 0 or a.department_id = $4)`;

  const { rows: [{ total }] } = await query(`select count(*) as total from audit_log a ${where}`, params);
  const { page, totalPages, offset } = paginate(total, toInt(req.query.page, 1));

  const { rows } = await query(
    `select a.audit_id, a.created_at, a.actor_user_id, a.actor_username, a.department_id,
            d.department_name, a.action, a.entity_type, a.entity_id, a.details
     from audit_log a
     left join department d on d.department_id = a.department_id
     ${where}
     order by a.created_at desc, a.audit_id desc
     limit ${PAGE_SIZE} offset $5`,
    [...params, offset]
  );

  // for the department filter dropdown
  const { rows: departments } = await query('select department_id, department_name from department order by department_name');
  res.json({ rows, page, total_pages: totalPages, total, departments });
});

export default router;
