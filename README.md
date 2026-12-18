# Supplify (React + Express + PostgreSQL on Supabase)

Same pages, same rules, same look as the PHP version, rebuilt as:

    client/    React (Vite) + React-Bootstrap       -> http://localhost:5173
    server/    Express 5 API                        -> http://localhost:4000
    database/  PostgreSQL schema + data for Supabase

## 1. Move the database from XAMPP/phpMyAdmin to Supabase

Easiest (data as of your July 19 dump): in the Supabase **SQL Editor**, paste and run
`database/supplify_postgres_5dept.sql` (schema + data).

If your XAMPP database has changed since then, re-export and convert it:

1. phpMyAdmin -> select `im2final` -> **Export** -> Quick, format SQL -> Go.
2. `node database/convert-mysql-dump.mjs path/to/im2final.sql data.sql`
3. In the Supabase SQL Editor run `database/schema.sql` once, then the contents of `data.sql`.

## 2. Run it

    cd server
    cp .env.example .env        # fill in DATABASE_URL (Supabase > Connect > Session pooler) and JWT_SECRET
    npm install
    npm run dev

    cd ../client
    npm install
    npm run dev                 # open http://localhost:5173

Existing PHP accounts keep working with their old passwords.

This version keeps only 5 departments (IT, HR, Finance, Operations, Sales). `database/supplify_postgres.sql` is the original 30-sub-department data; `database/cleanup_5_departments.sql` trims an already-loaded database down to 5.

## Join codes (signup)
Each department has a random join code (like `A3F9-C21B`). New employees type it at signup and land in that department.
Admins see their department's code on the Dashboard (Quick Info card) and can copy or regenerate it there. Regenerating
makes the old code stop working; existing accounts are unaffected. To list all codes:
`select department_name, join_code from department order by department_id;`

## Forgot password (email)
`/forgot-password` emails a one-time link (valid 30 minutes) to the account's email.
- Without email settings, the link is printed in the server terminal instead, which is enough for testing.
- For real email, fill in the `SMTP_*` and `MAIL_FROM` lines in `server/.env` (see `.env.example`). Gmail works with an App Password.
- Already loaded the database before this feature? Run `database/add_join_codes_and_password_reset.sql` once in the Supabase SQL Editor.

## Audit log, exports and reorder suggestions (admins)
Three admin pages under the **Admin Tools** menu:
- **Audit Log** - who approved or changed what: request and order status changes, orders placed, item add/edit/remove/condition
  changes, join-code regeneration and exports. The log is system-wide (the inventory is shared), so every admin sees which admin from which department did what, and can filter by department. Rows can't be edited or deleted.
  Other features can log with one line: `await logAudit(db, req.user, { action, entityType, entityId, details })` (`server/src/audit.js`).
  Call it with the transaction client so the log row commits or rolls back together with the change.
- **Reports** - download requests or stock orders as CSV or PDF, filtered by status and date range (all matching rows, not one page).
- **Reorder Suggestions** - items at or below their reorder level, with a suggested quantity (tops stock up to 2x the reorder level;
  `TARGET_MULTIPLIER` in `server/src/routes/reorder.js`). Pick items and place all the orders at once; it checks the department budget
  and skips items that already have a pending order.

Already loaded the database before this feature? Run `database/add_audit_log.sql` once in the Supabase SQL Editor, then `npm install` in `server/` (adds `pdfkit`).

## Pending commitments + live updates

1. In the Supabase SQL Editor, run `database/realtime_budget.sql` once.
2. `cd client`, `npm install`, then create `client/.env` from `client/.env.example`
   (Project URL and **publishable** key; never the secret / service_role key).
3. Restart `npm run dev`. The card shows "Live" when connected.

The channels are public, so Realtime's "Allow public access" setting must be on. Messages carry no data.
Without `client/.env` the app still works; it just doesn't update by itself.
