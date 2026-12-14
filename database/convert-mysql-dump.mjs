// Turns a phpMyAdmin / MySQL .sql export into a Postgres-ready, DATA-ONLY file.
//
//   node convert-mysql-dump.mjs path/to/im2final.sql [output.sql]
//
// Then, in the Supabase SQL Editor: run schema.sql first (once), then the output file.
import fs from 'node:fs';

const [, , input, output = 'supplify_data_postgres.sql'] = process.argv;
if (!input) {
  console.error('Usage: node convert-mysql-dump.mjs <mysql-dump.sql> [output.sql]');
  process.exit(1);
}

// Parents before children, so foreign keys are satisfied while inserting.
const TABLES = ['department', 'vendor', 'item_catalog', 'users', 'inventory', 'requests', 'orders'];
const IDENTITY = {
  vendor: 'vendor_id', item_catalog: 'item_id', users: 'user_id',
  inventory: 'inventory_id', requests: 'request_id', orders: 'order_id',
};

const src = fs.readFileSync(input, 'utf8');

// Rewrites MySQL string literals ('it\'s') into Postgres ones ('it''s'); everything outside strings is untouched.
function convertStatement(sql) {
  let out = '';
  let inString = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (!inString) {
      if (c === '`') continue; // MySQL backtick quoting is not needed
      if (c === "'") inString = true;
      out += c;
      continue;
    }
    if (c === '\\') {
      const n = sql[++i];
      if (n === "'") out += "''";
      else if (n === 'n') out += '\n';
      else if (n === 'r') out += '\r';
      else if (n === 't') out += '\t';
      else if (n === '0') out += '';
      else out += n; // \\ -> \   and   \" -> "
    } else if (c === "'") {
      if (sql[i + 1] === "'") { out += "''"; i++; } // already doubled
      else { inString = false; out += c; }
    } else {
      out += c;
    }
  }
  return out;
}

// Finds each "INSERT INTO `table` ... ;" statement (ends at a semicolon that is outside quotes).
function* insertStatements(text) {
  const re = /INSERT INTO `?(\w+)`?/g;
  let m;
  while ((m = re.exec(text))) {
    let inString = false;
    let i = m.index;
    for (; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (c === '\\') i++;
        else if (c === "'") inString = false;
      } else if (c === "'") inString = true;
      else if (c === ';') break;
    }
    yield { table: m[1], sql: text.slice(m.index, i + 1) };
    re.lastIndex = i;
  }
}

const byTable = Object.fromEntries(TABLES.map((t) => [t, []]));
for (const { table, sql } of insertStatements(src)) {
  if (byTable[table]) byTable[table].push(convertStatement(sql));
}

let out = '-- Data converted from a MySQL dump. Run schema.sql first.\n\n';
for (const t of TABLES) {
  out += `-- ${t}: ${byTable[t].length} INSERT statement(s)\n${byTable[t].join('\n')}\n\n`;
  console.log(`${t.padEnd(13)} ${byTable[t].length} INSERT statement(s)`);
}
out += '-- Make auto-numbering continue after the imported ids\n';
for (const [t, col] of Object.entries(IDENTITY)) {
  out += `select setval(pg_get_serial_sequence('${t}', '${col}'), (select coalesce(max(${col}), 1) from ${t}));\n`;
}
fs.writeFileSync(output, out);
console.log(`\nWrote ${output}`);
