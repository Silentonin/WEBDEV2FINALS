import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// GET /api/vendors?category=Stationery
router.get('/', requireAuth, async (req, res) => {
  const category = String(req.query.category ?? '');
  const { rows } = await query(
    `select vendor_id, vendor_name, vendor_category
     from vendor
     where $1::text = '' or vendor_category::text = $1
     order by vendor_name`,
    [category]
  );
  res.json({ vendors: rows });
});

export default router;
