import 'dotenv/config';
import pg from 'pg';

// Postgres sends numeric and bigint (COUNT/SUM results) as strings. Turn them into JS numbers.
pg.types.setTypeParser(1700, (v) => parseFloat(v)); // numeric
pg.types.setTypeParser(20, (v) => parseInt(v, 10)); // bigint

const isLocal = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || '');

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocal ? false : { rejectUnauthorized: false }, // Supabase requires SSL
});

// Run one query. Always pass values as the 2nd argument ($1, $2, ...), never glue them into the SQL text.
export const query = (text, params) => pool.query(text, params);

// Run several queries as ONE all-or-nothing unit (BEGIN ... COMMIT, or ROLLBACK if anything throws).
export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
