import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Modal, Table } from 'react-bootstrap';
import { api } from '../api.js';
import BudgetCard from '../components/BudgetCard.jsx';
import PendingCommitments from '../components/PendingCommitments.jsx';
import useLiveBudget from '../useLiveBudget.js';
import { useAuth } from '../AuthContext.jsx';
import Pager from '../components/Pager.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { fmtDate, peso } from '../format.js';

const headerStyle = { backgroundColor: '#1e3a5f' };

export default function Requests() {
  const { user } = useAuth();
  const { tick, status, refresh } = useLiveBudget(user.department_id);
  const [summary, setSummary] = useState(null);
  const [items, setItems] = useState([]);
  const [category, setCategory] = useState('');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState({ rows: [], total_pages: 1 });
  const [editing, setEditing] = useState(null); // the request row being edited, or null
  const [editQty, setEditQty] = useState('');
  const [message, setMessage] = useState(null); // { type: 'success' | 'danger', text }
  const [stockWarning, setStockWarning] = useState('');

  const showError = (err) => setMessage({ type: 'danger', text: err.message });
  const loadSummary = () => api('/dashboard/summary').then(setSummary).catch(showError);
  const loadHistory = useCallback(() => api(`/requests?page=${page}`).then(setHistory).catch(showError), [page]);

  useEffect(() => {
    loadSummary();
    api('/requests/items').then((d) => setItems(d.items)).catch(showError);
  }, [tick]);
  useEffect(() => { loadHistory(); }, [loadHistory, tick]);

  const itemsInCategory = items.filter((i) => i.category === category);

  async function submit(e) {
    e.preventDefault();
    const picked = items.find((i) => String(i.item_id) === itemId);
    if (picked && Number(quantity) > picked.quantity_in_stock) {
      setStockWarning(`Requested quantity exceeds available stock. Only ${picked.quantity_in_stock} unit(s) available.`);
      return;
    }
    try {
      await api('/requests', { method: 'POST', body: { item_id: itemId, quantity } });
      setMessage({ type: 'success', text: 'Request submitted!' });
      setItemId('');
      setQuantity('');
      refresh();
    } catch (err) {
      showError(err);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    try {
      await api(`/requests/${editing.request_id}`, { method: 'PATCH', body: { quantity: editQty } });
      setMessage({ type: 'success', text: 'Request updated!' });
      setEditing(null);
      refresh();
    } catch (err) {
      showError(err);
    }
  }

  async function remove(row) {
    if (!window.confirm('Delete this request?')) return;
    try {
      await api(`/requests/${row.request_id}`, { method: 'DELETE' });
      setMessage({ type: 'success', text: 'Request deleted!' });
      refresh();
    } catch (err) {
      showError(err);
    }
  }

  if (!summary) return <p>Loading…</p>;

  return (
    <>
      <h2 className="mb-4" style={{ color: '#1e3a5f' }}>Request Office Supplies</h2>
      <div className="mb-4"><BudgetCard title={`Budget — ${summary.department_name}`} summary={summary} /></div>
      <PendingCommitments tick={tick} liveStatus={status} />

      <Card className="mb-4">
        <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Submit a Request</h5></Card.Header>
        <Card.Body>
          {message && <Alert variant={message.type} dismissible onClose={() => setMessage(null)}>{message.text}</Alert>}
          <Form onSubmit={submit}>
            <Form.Group className="mb-3">
              <Form.Label>Category</Form.Label>
              <Form.Select value={category} onChange={(e) => { setCategory(e.target.value); setItemId(''); }} required>
                <option value="">Select a category</option>
                <option>Stationery</option>
                <option>Electronics</option>
                <option>Furniture</option>
              </Form.Select>
            </Form.Group>
            <Form.Group className="mb-3">
              <Form.Label>Item</Form.Label>
              <Form.Select value={itemId} onChange={(e) => setItemId(e.target.value)} disabled={!category} required>
                <option value="">{category ? 'Select an item' : 'Select a category first'}</option>
                {itemsInCategory.map((i) => {
                  const unavailable = i.status === 'Broken' || i.status === 'Expired';
                  return (
                    <option key={i.item_id} value={i.item_id} disabled={unavailable}>
                      {i.item_name} — {peso(i.unit_price)}{unavailable ? ` (${i.status})` : ''}
                    </option>
                  );
                })}
              </Form.Select>
              <Form.Text muted>
                {!category ? 'Please choose a category to see available items.' : itemsInCategory.length ? `Showing ${itemsInCategory.length} item(s) in this category.` : 'No items found in this category.'}
              </Form.Text>
            </Form.Group>
            <Form.Group className="mb-3">
              <Form.Label>Quantity</Form.Label>
              <Form.Control type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
            </Form.Group>
            <Button type="submit" className="w-100">Submit Request</Button>
          </Form>
        </Card.Body>
      </Card>

      <Card>
        <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Request History</h5></Card.Header>
        <Card.Body>
          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark"><tr><th>Item</th><th>Qty</th><th>Date</th><th>Status</th><th>Requested By</th><th>Actions</th></tr></thead>
              <tbody>
                {history.rows.length === 0 && <tr><td colSpan="6" className="text-center text-muted py-4">No requests yet.</td></tr>}
                {history.rows.map((r) => (
                  <tr key={r.request_id}>
                    <td>{r.item_name}</td>
                    <td>{r.quantity_requested}</td>
                    <td>{fmtDate(r.request_date)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td>{r.username ?? '—'}</td>
                    <td>
                      {r.can_edit ? (
                        <>
                          <Button size="sm" className="me-1" onClick={() => { setEditing(r); setEditQty(r.quantity_requested); }}>Edit</Button>
                          <Button size="sm" variant="danger" onClick={() => remove(r)}>Delete</Button>
                        </>
                      ) : (
                        <span className="text-muted small">No actions</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <Pager page={page} totalPages={history.total_pages} onChange={setPage} />
        </Card.Body>
      </Card>

      <Modal show={!!stockWarning} onHide={() => setStockWarning('')} centered>
        <Modal.Header closeButton><Modal.Title>Stock Warning</Modal.Title></Modal.Header>
        <Modal.Body className="text-center"><div style={{ fontSize: '2rem' }}>⚠️</div><p className="mb-0">{stockWarning}</p></Modal.Body>
        <Modal.Footer className="justify-content-center"><Button onClick={() => setStockWarning('')}>Okay</Button></Modal.Footer>
      </Modal>

      <Modal show={!!editing} onHide={() => setEditing(null)}>
        <Form onSubmit={saveEdit}>
          <Modal.Header closeButton><Modal.Title>Edit Request</Modal.Title></Modal.Header>
          <Modal.Body>
            <Form.Group className="mb-3"><Form.Label>Item</Form.Label><Form.Control value={editing?.item_name ?? ''} disabled /></Form.Group>
            <Form.Group><Form.Label>Quantity</Form.Label>
              <Form.Control type="number" min="1" value={editQty} onChange={(e) => setEditQty(e.target.value)} required />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save Changes</Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </>
  );
}
