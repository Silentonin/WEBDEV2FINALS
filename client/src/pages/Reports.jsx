import { useState } from 'react';
import { Alert, Button, Card, Col, Form, Row } from 'react-bootstrap';
import { downloadFile } from '../download.js';

const KINDS = [
  { kind: 'requests', title: 'Requests', statuses: ['Pending', 'Approved', 'Rejected'] },
  { kind: 'orders', title: 'Stock orders', statuses: ['Pending', 'Delivered', 'Rejected'] },
];

function ExportCard({ kind, title, statuses, onError }) {
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState('');

  async function download(format) {
    setBusy(format);
    try {
      const qs = new URLSearchParams({ format, status, from, to });
      await downloadFile(`/admin/export/${kind}?${qs}`, `supplify-${kind}.${format}`);
      onError(null);
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <Card className="mb-4">
      <Card.Header className="text-white" style={{ backgroundColor: '#2c5d8a' }}><h5 className="mb-0">{title}</h5></Card.Header>
      <Card.Body>
        <Row className="g-3">
          <Col md={4}>
            <Form.Label>Status</Form.Label>
            <Form.Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              {statuses.map((s) => <option key={s}>{s}</option>)}
            </Form.Select>
          </Col>
          <Col md={4}>
            <Form.Label>From</Form.Label>
            <Form.Control type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </Col>
          <Col md={4}>
            <Form.Label>To</Form.Label>
            <Form.Control type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </Col>
          <Col xs={12} className="d-flex gap-2">
            <Button disabled={!!busy} onClick={() => download('csv')}>{busy === 'csv' ? 'Preparing…' : 'Download CSV'}</Button>
            <Button variant="outline-primary" disabled={!!busy} onClick={() => download('pdf')}>{busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</Button>
          </Col>
        </Row>
      </Card.Body>
    </Card>
  );
}

export default function Reports() {
  const [error, setError] = useState(null);
  return (
    <>
      <h2 className="mb-4" style={{ color: '#1e3a5f' }}>Reports</h2>
      <p className="text-muted">Exports include every matching record for your department, not just the current page.</p>
      {error && <Alert variant="danger" dismissible onClose={() => setError(null)}>{error}</Alert>}
      {KINDS.map((k) => <ExportCard key={k.kind} {...k} onError={setError} />)}
    </>
  );
}
