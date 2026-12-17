import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Form, Row, Table } from 'react-bootstrap';
import { api } from '../api.js';
import PendingCommitments from '../components/PendingCommitments.jsx';
import useLiveBudget from '../useLiveBudget.js';
import { useAuth } from '../AuthContext.jsx';
import Pager from '../components/Pager.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { fmtDate, peso } from '../format.js';

const EMPTY_PAGE = { rows: [], total_pages: 1 };

export default function StockManagement() {
  const { user } = useAuth();
  const { tick, status: liveStatus, refresh } = useLiveBudget(user.department_id);
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState(EMPTY_PAGE);
  const [reqs, setReqs] = useState(EMPTY_PAGE);
  const [ordersPage, setOrdersPage] = useState(1);
  const [reqsPage, setReqsPage] = useState(1);
  const [message, setMessage] = useState(null);
  const [category, setCategory] = useState('');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('');

  const showError = (err) => setMessage({ type: 'danger', text: err.message });
  const loadOrders = useCallback(() => api(`/admin/orders?page=${ordersPage}`).then(setOrders).catch(showError), [ordersPage]);
  const loadReqs = useCallback(() => api(`/admin/requests?page=${reqsPage}`).then(setReqs).catch(showError), [reqsPage]);

  useEffect(() => { api('/requests/items').then((d) => setItems(d.items)).catch(showError); }, [tick]);
  useEffect(() => { loadOrders(); }, [loadOrders, tick]);
  useEffect(() => { loadReqs(); }, [loadReqs, tick]);

  const picked = items.find((i) => String(i.item_id) === itemId);
  const total = picked && quantity > 0 ? picked.unit_price * quantity : null;

  async function placeOrder(e) {
    e.preventDefault();
    try {
      await api('/admin/orders', { method: 'POST', body: { item_id: itemId, quantity } });
      setMessage({ type: 'success', text: 'Order placed!' });
      setItemId(''); setQuantity('');
      refresh();
    } catch (err) { showError(err); }
  }

  // Used by both status dropdowns. We reload both tables afterwards because approving/delivering changes stock and budget.
  async function changeStatus(url, status) {
    try {
      const d = await api(url, { method: 'PATCH', body: { status } });
      setMessage({ type: 'success', text: d.message });
    } catch (err) { showError(err); }
    refresh();
  }

  return (
    <>
      <h2 className="mb-4" style={{ color: '#1e3a5f' }}>Stock Management</h2>
      {message && <Alert variant={message.type} dismissible onClose={() => setMessage(null)}>{message.text}</Alert>}

      <PendingCommitments tick={tick} liveStatus={liveStatus} />

      <Card className="mb-4">
        <Card.Header className="text-white" style={{ backgroundColor: '#1e3a5f' }}><h5 className="mb-0">Order New Stock</h5></Card.Header>
        <Card.Body>
          <Form onSubmit={placeOrder}>
            <Row className="g-3">
              <Col md={3}>
                <Form.Label>Category</Form.Label>
                <Form.Select value={category} onChange={(e) => { setCategory(e.target.value); setItemId(''); }} required>
                  <option value="">Select category</option><option>Stationery</option><option>Electronics</option><option>Furniture</option>
                </Form.Select>
              </Col>
              <Col md={3}>
                <Form.Label>Item</Form.Label>
                <Form.Select value={itemId} onChange={(e) => setItemId(e.target.value)} disabled={!category} required>
                  <option value="">{category ? 'Select item' : 'Select category first'}</option>
                  {items.filter((i) => i.category === category).map((i) => (
                    <option key={i.item_id} value={i.item_id}>{i.item_name} ({peso(i.unit_price)})</option>
                  ))}
                </Form.Select>
              </Col>
              <Col md={3}>
                <Form.Label>Supplier</Form.Label>
                <Form.Control readOnly value={picked?.vendor_name ?? ''} placeholder="Select item first" />
              </Col>
              <Col md={3}>
                <Form.Label>Quantity</Form.Label>
                <Form.Control type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
              </Col>
              <Col md={6}>
                <Form.Label>Total Cost</Form.Label>
                <Form.Control readOnly value={total ? peso(total) : ''} placeholder="Select item and enter quantity" />
              </Col>
              <Col xs={12}><Button type="submit">Place Order</Button></Col>
            </Row>
          </Form>
        </Card.Body>
      </Card>

      <Card className="mb-4">
        <Card.Header className="text-white" style={{ backgroundColor: '#2c5d8a' }}><h5 className="mb-0">Stock Orders</h5></Card.Header>
        <Card.Body>
          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark"><tr><th>Item</th><th>Supplier</th><th>Qty</th><th>Total</th><th>Budget Left</th><th>Date</th><th>Status</th><th>Update</th></tr></thead>
              <tbody>
                {orders.rows.length === 0 && <tr><td colSpan="8" className="text-center text-muted py-4">No orders yet.</td></tr>}
                {orders.rows.map((o) => (
                  <tr key={o.order_id}>
                    <td>{o.item_name}</td><td>{o.vendor_name}</td><td>{o.quantity_ordered}</td>
                    <td>{peso(o.total_cost)}</td><td>{peso(o.budget_after_order)}</td><td>{fmtDate(o.order_date)}</td>
                    <td><StatusBadge status={o.delivery_status} /></td>
                    <td>
                      <Form.Select size="sm" value={o.delivery_status} onChange={(e) => changeStatus(`/admin/orders/${o.order_id}/status`, e.target.value)}>
                        <option>Pending</option><option>Delivered</option><option>Rejected</option>
                      </Form.Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <Pager page={ordersPage} totalPages={orders.total_pages} onChange={setOrdersPage} />
        </Card.Body>
      </Card>

      <Card>
        <Card.Header className="text-white" style={{ backgroundColor: '#243447' }}><h5 className="mb-0">Request Review</h5></Card.Header>
        <Card.Body>
          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark"><tr><th>Item</th><th>Department</th><th>Requested By</th><th>Qty</th><th>Date</th><th>Status</th><th>Update</th></tr></thead>
              <tbody>
                {reqs.rows.length === 0 && <tr><td colSpan="7" className="text-center text-muted py-4">No requests.</td></tr>}
                {reqs.rows.map((r) => (
                  <tr key={r.request_id}>
                    <td>{r.item_name}</td><td>{r.department_name}</td><td>{r.username ?? '—'}</td>
                    <td>{r.quantity_requested}</td><td>{fmtDate(r.request_date)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td>
                      <Form.Select size="sm" value={r.status} onChange={(e) => changeStatus(`/admin/requests/${r.request_id}/status`, e.target.value)}>
                        <option>Pending</option><option>Approved</option><option>Rejected</option>
                      </Form.Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <Pager page={reqsPage} totalPages={reqs.total_pages} onChange={setReqsPage} />
        </Card.Body>
      </Card>
    </>
  );
}
