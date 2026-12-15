import { Router } from 'express';
import auditRoutes from './audit.js';       // feature 4
import exportRoutes from './exports.js';    // feature 5
import reorderRoutes from './reorder.js';   // feature 6

// One router for features 4-6, so index.js only needs a single line:
//   app.use('/api/admin', adminExtrasRoutes);
const router = Router();
router.use('/audit', auditRoutes);
router.use('/export', exportRoutes);
router.use('/reorder', reorderRoutes);

export default router;
