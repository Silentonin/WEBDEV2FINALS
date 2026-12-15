import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { query } from './db.js';
import authRoutes from './routes/auth.js';
import inventoryRoutes from './routes/inventory.js';
import vendorRoutes from './routes/vendors.js';
import requestRoutes from './routes/requests.js';
import adminRoutes from './routes/admin.js';
import dashboardRoutes from './routes/dashboard.js';
import adminExtrasRoutes from './routes/adminExtras.js'; // features 4-6: audit log, exports, reorder

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN }));
app.use(express.json());

app.get('/api/health', async (req, res) => {
  await query('select 1');
  res.json({ ok: true });
});
app.use('/api/auth', authRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', adminExtrasRoutes);
app.use('/api/dashboard', dashboardRoutes);

// One place that turns errors into JSON responses
app.use((err, req, res, next) => {
  if (err.code === '23503') return res.status(400).json({ error: 'That refers to something that does not exist.' });
  if (err.code === '23505') return res.status(409).json({ error: 'That value already exists.' });
  if (err.code === '23514') return res.status(400).json({ error: 'A value is outside the allowed range.' });
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : err.message });
});

const port = process.env.PORT || 4000;
const server = app.listen(port, () => console.log(`API running on http://localhost:${port}`));
server.keepAliveTimeout = 65000; 
server.headersTimeout = 66000;
