// Feature 4: audit log helper.
//
//   await logAudit(db, req.user, {
//     action: 'request.status_changed', entityType: 'request', entityId: id,
//     details: { from: 'Pending', to: 'Approved' },
//   });
//
// `db` is the transaction client from withTransaction (so the log row commits or rolls back
// together with the change it describes) or `pool` from db.js when there is no transaction.

export async function logAudit(db, user, { action, entityType, entityId = null, details = {} }) {
  await db.query(
    `insert into audit_log (actor_user_id, actor_username, department_id, action, entity_type, entity_id, details)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [user.user_id, user.username, user.department_id, action, entityType, entityId, JSON.stringify(details)]
  );
}

// Treat 10 and "10.00" as the same value, null and undefined as the same value.
const norm = (v) => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const n = Number(v);
  return Number.isNaN(n) ? v : n;
};

// diffFields({ price: 10, qty: 5 }, { price: 12, qty: 5 }, ['price', 'qty'])
//   -> { price: { from: 10, to: 12 } }       (only the fields that really changed)
export function diffFields(before, after, fields) {
  const changes = {};
  for (const f of fields) {
    if (norm(before[f]) !== norm(after[f])) changes[f] = { from: norm(before[f]), to: norm(after[f]) };
  }
  return changes;
}
