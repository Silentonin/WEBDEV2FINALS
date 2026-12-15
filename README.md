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
