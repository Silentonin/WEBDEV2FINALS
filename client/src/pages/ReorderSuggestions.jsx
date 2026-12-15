import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, Form, Table } from 'react-bootstrap';
import { api } from '../api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import { peso } from '../format.js';

export default function ReorderSuggestions() {
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState({}); // item_id -> quantity (as typed)
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api('/admin/reorder/suggestions').then(setData).catch((e) => setMessage({ type: 'danger', text: e.message })),
    []
  );
  useEffect(() => { load(); }, [load]);

  const items = data?.items ?? [];
  const orderable = items.filter((i) => !i.has_pending_order);

  const chosen = useMemo(
    () => orderable.filter((i) => picked[i.item_id] !== undefined),
    [orderable, picked]
  );
  const total = chosen.reduce((sum, i) => sum + i.unit_price * (Number(picked[i.item_id]) || 0), 0);
  const overBudget = data && total > data.remaining_budget;
  const badQty = chosen.some((i) => !Number.isInteger(Number(picked[i.item_id])) || Number(picked[i.item_id]) < 1);

  const toggle = (item) => setPicked((p) => {
    const next = { ...p };
    if (next[item.item_id] === undefined) next[item.item_id] = String(item.suggested_qty);
    else delete next[item.item_id];
    return next;
  });
  const toggleAll = () => setPicked(
    chosen.length === orderable.length ? {} : Object.fromEntries(orderable.map((i) => [i.item_id, String(i.suggested_qty)]))
  );

  async function place() {
    setBusy(true);
    try {
      const body = { items: chosen.map((i) => ({ item_id: i.item_id, quantity: Number(picked[i.item_id]) })) };
      const d = await api('/admin/reorder/place', { method: 'POST', body });
      setMessage({ type: 'success', text: `Placed ${d.order_ids.length} order(s) totalling ${peso(d.total_cost)}.` });
      setPicked({});
    } catch (err) {
      setMessage({ type: 'danger', text: err.message });
    } finally {
      setBusy(false);
      load();
    }
  }

  return (
    <>
      <h2 className="mb-4" style={{ color: '#1e3a5f' }}>Reorder Suggestions</h2>
      {message && <Alert variant={message.type} dismissible onClose={() => setMessage(null)}>{message.text}</Alert>}

      <Card>
        <Card.Header className="text-white d-flex justify-content-between" style={{ backgroundColor: '#2c5d8a' }}>
          <h5 className="mb-0">Items at or below their reorder level</h5>
          {data && <span>Budget left: {peso(data.remaining_budget)}</span>}
        </Card.Header>
        <Card.Body>
          {data && (
            <p className="text-muted">
              Suggested quantities bring each item back up to {data.target_multiplier}× its reorder level.
              Items with an order already pending are skipped.
            </p>
          )}
          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark">
                <tr>
                  <th style={{ width: 40 }}>
                    <Form.Check aria-label="Select all" disabled={orderable.length === 0}
                      checked={orderable.length > 0 && chosen.length === orderable.length} onChange={toggleAll} />
                  </th>
                  <th>Item</th><th>Supplier</th><th>In stock</th><th>Reorder level</th><th>Status</th><th>Order qty</th><th>Est. cost</th>
                </tr>
              </thead>
              <tbody>
                {data && items.length === 0 && <tr><td colSpan="8" className="text-center text-muted py-4">Everything is above its reorder level.</td></tr>}
                {items.map((i) => {
                  const on = picked[i.item_id] !== undefined;
                  const qty = Number(picked[i.item_id]) || 0;
                  return (
                    <tr key={i.item_id}>
                      <td>
                        <Form.Check aria-label={`Select ${i.item_name}`} disabled={i.has_pending_order} checked={on} onChange={() => toggle(i)} />
                      </td>
                      <td>{i.item_name}</td><td>{i.vendor_name}</td>
                      <td>{i.quantity_in_stock}</td><td>{i.reorderlvl}</td>
                      <td>
                        <StatusBadge status={i.status} />{' '}
                        {i.has_pending_order && <Badge bg="info">Order pending ({i.pending_qty})</Badge>}
                      </td>
                      <td style={{ width: 120 }}>
                        {i.has_pending_order ? '—' : (
                          <Form.Control size="sm" type="number" min="1" disabled={!on}
                            value={on ? picked[i.item_id] : i.suggested_qty}
                            onChange={(e) => setPicked((p) => ({ ...p, [i.item_id]: e.target.value }))} />
                        )}
                      </td>
                      <td>{peso(on ? i.unit_price * qty : i.estimated_cost)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>

          <div className="d-flex align-items-center gap-3 mt-3">
            <Button disabled={busy || chosen.length === 0 || badQty || overBudget} onClick={place}>
              Place {chosen.length || ''} order{chosen.length === 1 ? '' : 's'}
            </Button>
            {chosen.length > 0 && <span>Total {peso(total)}</span>}
            {overBudget && <span className="text-danger">This is more than your remaining budget.</span>}
          </div>
        </Card.Body>
      </Card>
    </>
  );
}
