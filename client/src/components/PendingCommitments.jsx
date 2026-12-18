import { useEffect, useState } from 'react';
import { Alert, Badge, Card, Table } from 'react-bootstrap';
import { api } from '../api.js';
import { fmtDate, peso } from '../format.js';

const LIVE = { live: ['success', 'Live'], connecting: ['warning', 'Reconnecting…'], off: ['secondary', 'Live updates off'] };

function Figure({ label, value, color }) {
  return (
    <div className="col-6 col-md-3">
      <div className="p-2 border rounded h-100">
        <small className="text-muted d-block">{label}</small>
        <strong className={color}>{peso(value)}</strong>
      </div>
    </div>
  );
}

export default function PendingCommitments({ tick, liveStatus }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stale = false; // ignore an older response that arrives after a newer one
    api('/dashboard/commitments')
      .then((d) => { if (!stale) { setData(d); setError(''); } })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [tick]);

  const [bg, text] = LIVE[liveStatus];

  return (
    <Card className="mb-4">
      <Card.Header className="text-white d-flex justify-content-between align-items-center" style={{ backgroundColor: '#1e3a5f' }}>
        <h5 className="mb-0">Pending Commitments</h5>
        <Badge bg={bg} text={bg === 'warning' ? 'dark' : undefined}>{text}</Badge>
      </Card.Header>
      <Card.Body>
        {error && <Alert variant="danger">Could not refresh: {error}</Alert>}
        {!data ? (!error && <p className="text-muted mb-0">Loading…</p>) : (
          <>
            <div className="row g-2 text-center mb-3">
              <Figure label="Remaining" value={data.remaining_budget} color="text-success" />
              <Figure label="Pending requests (not deducted)" value={data.pending_requests} color="text-warning-emphasis" />
              <Figure label="Pending orders" value={data.pending_orders} color="text-warning-emphasis" />
              <Figure label="Available after pending orders" value={data.available_budget} color={data.available_budget < 0 ? 'text-danger' : 'text-primary'} />
            </div>
            {data.available_budget < 0 && (
              <Alert variant="danger">Over-committed by {peso(-data.available_budget)}. Not everything pending can go through.</Alert>
            )}
            {data.items.length === 0 ? (
              <p className="text-muted mb-0">Nothing to list.</p>
            ) : (
              <div className="table-responsive" style={{ maxHeight: 320 }}>
                <Table striped hover className="mb-0">
                  <thead className="table-dark"><tr><th>Type</th><th>Item</th><th>Qty</th><th>By / Supplier</th><th>Date</th><th>Cost</th><th>Left after</th></tr></thead>
                  <tbody>
                    {data.items.map((c) => (
                      <tr key={`${c.kind}-${c.id}`}>
                        <td>{c.kind === 'order' ? 'Order' : 'Request'}</td>
                        <td>{c.item_name}</td>
                        <td>{c.quantity}</td>
                        <td>{c.party ?? '—'}</td>
                        <td>{fmtDate(c.created)}</td>
                        <td>{peso(c.cost)}</td>
                        <td className={c.balance_after < 0 ? 'text-danger fw-bold' : ''}>{peso(c.balance_after)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
            <small className="text-muted d-block mt-2">“Left after” counts pending stock orders, oldest first. Requests do not affect the budget.</small>
          </>
        )}
      </Card.Body>
    </Card>
  );
}
