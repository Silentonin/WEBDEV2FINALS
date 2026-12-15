import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../db.js';
import { HttpError } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();


const DEPARTMENTS = { IT: 201, HR: 207, Finance: 213, Operations: 219, Sales: 225 };

function passwordProblem(pw) {
  if (pw.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(pw)) return 'Password must contain at least one uppercase letter.';
  if (!/[\W_]/.test(pw)) return 'Password must contain at least one special character.';
  return null;
}

router.post('/signup', async (req, res) => {
  const username = String(req.body.username ?? '').trim();
  const email = String(req.body.email ?? '').trim();
  const password = String(req.body.password ?? '');
  const confirm = String(req.body.confirm_password ?? '');
  const deptGroup = String(req.body.dept_group ?? '');

  if (!username || !email) throw new HttpError(400, 'Username and email are required.');
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);
  if (password !== confirm) throw new HttpError(400, 'Passwords do not match.');
  if (!Object.hasOwn(DEPARTMENTS, deptGroup)) throw new HttpError(400, 'Please select a valid department.');
  const departmentId = DEPARTMENTS[deptGroup];

  const dup = await query(
    'select 1 from users where lower(email) = lower($1) or lower(username) = lower($2)',
    [email, username]
  );
  if (dup.rowCount > 0) throw new HttpError(409, 'Email or username already taken.');

  const hash = await bcrypt.hash(password, 10);
  await query(
    `insert into users (username, email, password, role, department_id) values ($1, $2, $3, 'Employee', $4)`,
    [username, email, hash, departmentId]
  );
  res.status(201).json({ message: 'Account created. You can log in now.' });
});

router.post('/login', async (req, res) => {
  const email = String(req.body.email ?? '').trim();
  const password = String(req.body.password ?? '');

  const { rows } = await query(
    `select u.user_id, u.username, u.password, u.role, u.department_id, d.department_name
     from users u
     join department d on d.department_id = u.department_id
     where lower(u.email) = lower($1)`,
    [email]
  );
  const user = rows[0];

  // PHP wrote hashes starting with $2y$. bcryptjs reads the same hash if it starts with $2a$.
  const stored = user && user.password.startsWith('$2y$') ? '$2a$' + user.password.slice(4) : user?.password;
  const ok = user && (await bcrypt.compare(password, stored));
  if (!ok) throw new HttpError(401, 'Incorrect email or password.');

  const payload = {
    user_id: user.user_id,
    username: user.username,
    role: user.role,
    department_id: user.department_id,
  };
  const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, user: { ...payload, department_name: user.department_name } });
});

router.get('/me', requireAuth, async (req, res) => {
  const { rows } = await query(
    `select u.user_id, u.username, u.role, u.department_id, d.department_name
     from users u join department d on d.department_id = u.department_id
     where u.user_id = $1`,
    [req.user.user_id]
  );
  if (!rows[0]) throw new HttpError(401, 'Account no longer exists.');
  res.json({ user: rows[0] });
});

export default router;
