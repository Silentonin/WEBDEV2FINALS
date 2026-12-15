import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, withTransaction } from '../db.js';
import { sendMail } from '../mailer.js';
import { HttpError } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// "a3f9 c21b" / "A3F9-C21B" / "a3f9c21b" are all the same code
const normalizeCode = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const RESET_MINUTES = 30;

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
  const joinCode = normalizeCode(req.body.join_code);

  if (!username || !email) throw new HttpError(400, 'Username and email are required.');
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);
  if (password !== confirm) throw new HttpError(400, 'Passwords do not match.');
  if (!joinCode) throw new HttpError(400, 'Please enter your department join code.');

  // The join code decides the department
  const { rows: [dept] } = await query(
    `select department_id from department where replace(upper(join_code), '-', '') = $1`,
    [joinCode]
  );
  if (!dept) throw new HttpError(400, 'Invalid join code.');
  const departmentId = dept.department_id;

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

// ---------- Forgot / reset password ----------

// POST /api/auth/forgot-password   body: { email }
// Always answers the same way, so nobody can use this form to find out which emails are registered.
router.post('/forgot-password', async (req, res) => {
  const email = String(req.body.email ?? '').trim();
  if (!email) throw new HttpError(400, 'Please enter your email.');
  const reply = { message: `If that email is registered, we sent a password reset link. It expires in ${RESET_MINUTES} minutes.` };

  await query('delete from password_reset where expires_at < now()'); // tidy up old links

  const { rows: [user] } = await query(
    'select user_id, username, email from users where lower(email) = lower($1)',
    [email]
  );
  if (!user) return res.json(reply);

  // at most one email per minute per account (stops the form being used to spam someone)
  const recent = await query(
    `select 1 from password_reset where user_id = $1 and created_at > now() - interval '1 minute'`,
    [user.user_id]
  );
  if (recent.rowCount > 0) return res.json(reply);

  const token = crypto.randomBytes(32).toString('hex');
  await query(
    `insert into password_reset (user_id, token_hash, expires_at)
     values ($1, $2, now() + make_interval(mins => $3))`,
    [user.user_id, sha256(token), RESET_MINUTES]
  );

  const link = `${process.env.CLIENT_ORIGIN}/reset-password?token=${token}`;
  try {
    await sendMail({
      to: user.email,
      subject: 'Reset your Supplify password',
      text:
        `Hi ${user.username},\n\n` +
        `Someone asked to reset the password for your Supplify account. Use this link to choose a new one:\n\n${link}\n\n` +
        `The link works once and expires in ${RESET_MINUTES} minutes. If this wasn't you, ignore this email and your password stays the same.`,
    });
  } catch (err) {
    console.error('Could not send the reset email:', err.message); // check your SMTP settings in .env
  }
  res.json(reply);
});

// POST /api/auth/reset-password   body: { token, password, confirm_password }
router.post('/reset-password', async (req, res) => {
  const token = String(req.body.token ?? '');
  const password = String(req.body.password ?? '');
  const confirm = String(req.body.confirm_password ?? '');

  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);
  if (password !== confirm) throw new HttpError(400, 'Passwords do not match.');

  const hash = await bcrypt.hash(password, 10);
  await withTransaction(async (db) => {
    const { rows: [row] } = await db.query(
      `select user_id from password_reset
       where token_hash = $1 and expires_at > now()
       for update`,
      [sha256(token)]
    );
    if (!row) throw new HttpError(400, 'This reset link is invalid or has expired. Please request a new one.');

    await db.query('update users set password = $1 where user_id = $2', [hash, row.user_id]);
    await db.query('delete from password_reset where user_id = $1', [row.user_id]); // the link works only once
  });
  res.json({ message: 'Your password has been changed. You can log in now.' });
});

export default router;
