# Supplify (React + Express + PostgreSQL on Supabase)

Same pages, same rules, same look as the PHP version, rebuilt as:

    client/    React (Vite) + React-Bootstrap       -> http://localhost:5173
    server/    Express 5 API                        -> http://localhost:4000
    database/  PostgreSQL schema + data for Supabase

## 1. Move the database from XAMPP/phpMyAdmin to Supabase

Easiest (data as of your July 19 dump): in the Supabase **SQL Editor**, paste and run
`database/supplify_postgres.sql` (schema + data).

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
