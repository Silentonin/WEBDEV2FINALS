import { Card, ProgressBar } from 'react-bootstrap';
import { peso } from '../format.js';

export default function BudgetCard({ title, summary }) {
  const pct = summary.percent_used;
  const variant = pct >= 90 ? 'danger' : pct >= 60 ? 'warning' : 'primary';
  return (
    <Card className="h-100">
      <Card.Header className="text-white" style={{ backgroundColor: '#1e3a5f' }}>
        <h5 className="mb-0">{title}</h5>
      </Card.Header>
      <Card.Body>
        <div className="row text-center mb-3">
          <div className="col-4"><div className="p-2 border rounded"><small className="text-muted d-block">Allocated</small><strong className="text-primary">{peso(summary.allocated_budget)}</strong></div></div>
          <div className="col-4"><div className="p-2 border rounded"><small className="text-muted d-block">Used</small><strong className="text-danger">{peso(summary.used_budget)}</strong></div></div>
          <div className="col-4"><div className="p-2 border rounded"><small className="text-muted d-block">Remaining</small><strong className="text-success">{peso(summary.remaining_budget)}</strong></div></div>
        </div>
        <ProgressBar now={Math.min(pct, 100)} variant={variant} />
        <p className="text-center mt-2 text-muted small">{pct.toFixed(1)}% used</p>
      </Card.Body>
    </Card>
  );
}
