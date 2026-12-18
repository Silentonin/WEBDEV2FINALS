import { useEffect, useState } from 'react';
import { Alert, Badge, Card, Col, Form, Row, Table } from 'react-bootstrap';
import { api } from '../api.js';
import Pager from '../components/Pager.jsx';
import { fmtDate } from '../format.js';

const ENTITY_TYPES = ['request', 'order', 'item', 'export'];

const ACTION_LABELS = {
  'request.status_changed': 'Request status changed',
  'order.created': 'Order placed',
  'order.status_changed': 'Order status changed',
  'item.created': 'Item added',
  'item.updated': 'Item edited',
  'item.removed': 'Item removed',
  'item.condition_changed': 'Item condition changed',
  'department.join_code_regenerated': 'Join code regenerated',
  'export.requests': 'Requests exported',
  'export.orders': 'Orders exported',
};

const show = (v) => (v === null || v === undefined ? 'empty' : String(v));

// One readable line for the Details column
function summarize(row) {
  const d = row.details ?? {};
  switch (row.action) {
    case 'request.status_changed':
    case 'order.status_changed':
      return `${d.item_name ? `${d.item_name}: ` : ''}${d.from} → ${d.to} (qty ${d.quantity})`;
    case 'order.created':
      return `${d.item_name}, qty ${d.quantity}${d.source === 'reorder_suggestion' ? ' (from reorder suggestion)' : ''}`;
    case 'item.created':
      return `${d.item_name}, qty ${d.quantity}`;
    case 'item.removed':
      return d.item_name;
    case 'item.condition_changed':
      return `${d.item_name}: ${show(d.from)} → ${d.to}`;
    case 'item.updated':
      return `${d.item_name}: ` + Object.entries(d.changes ?? {}).map(([f, c]) => `${f} ${show(c.from)} → ${show(c.to)}`).join('; ');
    case 'department.join_code_regenerated':
      return 'Old code no longer works';
    case 'export.requests':
    case 'export.orders':
      return `${String(d.format).toUpperCase()}, ${d.rows} row(s)`;
    default:
      return JSON.stringify(d);
  }
}

export default function AuditLog() {
  const [data, setData] = useState({ rows: [], total_pages: 1 });
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [actor, setActor] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    const qs = new URLSearchParams({ page, entity_type: entityType, actor, department_id: departmentId });
    api(`/admin/audit?${qs}`).then(setData).catch((e) => setError(e.message));
  }, [page, entityType, actor, departmentId]);

  return (
    <>
      <h2 className="mb-4" style={{ color: '#1e3a5f' }}>Audit Log</h2>
      {error && <Alert variant="danger" dismissible onClose={() => setError(null)}>{error}</Alert>}

      <Card>
        <Card.Header className="text-white" style={{ backgroundColor: '#2c5d8a' }}><h5 className="mb-0">Who changed what (all departments)</h5></Card.Header>
        <Card.Body>
          <Row className="g-3 mb-3">
            <Col md={4}>
              <Form.Label>Type</Form.Label>
              <Form.Select value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}>
                <option value="">All</option>
                {ENTITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </Form.Select>
            </Col>
            <Col md={4}>
              <Form.Label>Department</Form.Label>
              <Form.Select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setPage(1); }}>
                <option value="">All departments</option>
                {(data.departments ?? []).map((d) => <option key={d.department_id} value={d.department_id}>{d.department_name}</option>)}
              </Form.Select>
            </Col>
            <Col md={4}>
              <Form.Label>Done by</Form.Label>
              <Form.Control placeholder="Username" value={actor} onChange={(e) => { setActor(e.target.value); setPage(1); }} />
            </Col>
          </Row>

          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark"><tr><th>When</th><th>Who</th><th>Department</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
              <tbody>
                {data.rows.length === 0 && <tr><td colSpan="6" className="text-center text-muted py-4">Nothing logged yet.</td></tr>}
                {data.rows.map((r) => (
                  <tr key={r.audit_id}>
                    <td>{fmtDate(r.created_at)}</td>
                    <td>{r.actor_username ?? '—'}</td>
                    <td>{r.department_name ?? '—'}</td>
                    <td><Badge bg="secondary">{ACTION_LABELS[r.action] ?? r.action}</Badge></td>
                    <td>{r.entity_id ? `${r.entity_type} #${r.entity_id}` : r.entity_type}</td>
                    <td>{summarize(r)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <Pager page={page} totalPages={data.total_pages} onChange={setPage} />
        </Card.Body>
      </Card>
    </>
  );
}
