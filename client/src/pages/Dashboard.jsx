import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, ButtonGroup, Button, Card, Form, ProgressBar, Table } from 'react-bootstrap';
import { Bar } from 'react-chartjs-2';
import { Chart as ChartJS, BarElement, CategoryScale, Legend, LinearScale, Tooltip } from 'chart.js';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import BudgetCard from '../components/BudgetCard.jsx';
import JoinCode from '../components/JoinCode.jsx';
import PendingCommitments from '../components/PendingCommitments.jsx';
import useLiveBudget from '../useLiveBudget.js';
import Pager from '../components/Pager.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { fmtDate, peso } from '../format.js';

ChartJS.register(BarElement, CategoryScale, LinearScale, Legend, Tooltip); // tell Chart.js which parts we use

const headerStyle = { backgroundColor: '#1e3a5f' };

// Loads `path` from the API. Gives back { data, error, loading } so every card can show all three states.
// `refreshKey` reloads it (the live-budget tick). If the path changes while a request is still running,
// the old answer is ignored, so a slow response can never overwrite a newer one.
function useFetch(path, refreshKey = 0) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  useEffect(() => {
    let ignore = false;
    api(path)
      .then((data) => { if (!ignore) setState({ data, error: '', loading: false }); })
      .catch((err) => { if (!ignore) setState((s) => ({ data: s.data, error: err.message, loading: false })); });
    return () => { ignore = true; };
  }, [path, refreshKey]);
  return state;
}

// One small number card. Pass `to` to make it a link.
function StatTile({ label, value, color, to }) {
  const body = (
    <Card className="h-100" style={{ borderLeft: `4px solid ${color}` }}>
      <Card.Body className="py-3">
        <div className="text-muted small">{label}</div>
        <div className="fs-3 fw-semibold" style={{ color: '#1e3a5f' }}>{value}</div>
      </Card.Body>
    </Card>
  );
  return to ? <Link to={to} className="text-decoration-none d-block h-100">{body}</Link> : body;
}

const PERIODS = [
  { key: 'weekly', label: 'This week' },
  { key: 'monthly', label: 'This month' },
  { key: 'yearly', label: 'This year' },
];

function TopItemsChart() {
  const { data, error, loading } = useFetch('/dashboard/top-items');
  const [period, setPeriod] = useState('yearly');

  if (loading && !data) return <p className="text-muted mb-0">Loading chart…</p>;
  if (!data) return <Alert variant="danger" className="mb-0">Could not load the chart: {error}</Alert>;

  // The server sends non-overlapping slices (week, rest of month, rest of year). Add them up to get
  // the real total for the period the user picked.
  const totals = data.labels.map((label, i) => ({
    label,
    weekly: data.weekly[i],
    monthly: data.weekly[i] + data.monthly[i],
    yearly: data.weekly[i] + data.monthly[i] + data.yearly[i],
  }));
  const rows = totals.filter((t) => t[period] > 0).sort((a, b) => b[period] - a[period]);
  const periodLabel = PERIODS.find((p) => p.key === period).label.toLowerCase();

  return (
    <>
      <ButtonGroup size="sm" className="mb-3">
        {PERIODS.map((p) => (
          <Button key={p.key} variant={period === p.key ? 'primary' : 'outline-primary'} onClick={() => setPeriod(p.key)}>
            {p.label}
          </Button>
        ))}
      </ButtonGroup>

      {rows.length === 0 ? (
        <p className="text-muted mb-0">No requests {periodLabel} yet.</p>
      ) : (
        <Bar
          data={{
            labels: rows.map((r) => r.label),
            datasets: [{ label: 'Quantity requested', data: rows.map((r) => r[period]), backgroundColor: '#4a7ebb' }],
          }}
          options={{
            indexAxis: 'y',
            responsive: true,
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Quantity Requested' } } },
          }}
        />
      )}
    </>
  );
}

function LowStockCard() {
  const { data, error, loading } = useFetch('/inventory/low-stock');
  if (loading && !data) return <p className="text-muted mb-0">Loading…</p>;
  if (!data) return <Alert variant="danger" className="mb-0">Could not load low-stock items: {error}</Alert>;
  const items = data.items;
  if (items.length === 0) return <p className="text-muted mb-0">No items are currently near their reorder threshold.</p>;
  return (
    <ul className="list-unstyled mb-0">
      {items.map((it) => (
        <li key={it.item_name} className="py-2 border-bottom">
          <div className="d-flex justify-content-between gap-2">
            <span className="fw-semibold">{it.item_name}</span>
            <span className={it.at_risk ? 'badge bg-danger align-self-start' : 'badge bg-warning text-dark align-self-start'}>
              {it.at_risk ? 'At Reorder Level' : 'Near Threshold'}
            </span>
          </div>
          <ProgressBar now={it.fill_percent} variant={it.at_risk ? 'danger' : 'warning'} style={{ height: 10 }} className="my-1" />
          <small className="text-muted">{it.quantity_in_stock} in stock · reorder at {it.reorderlvl}</small>
        </li>
      ))}
    </ul>
  );
}

const STATUS_FILTERS = ['All', 'Pending', 'Approved', 'Rejected'];

export default function Dashboard() {
  const { user } = useAuth();
  const isAdmin = user.role === 'Admin';
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('All');

  const { tick, status: liveStatus } = useLiveBudget(user.department_id);

  const summary = useFetch('/dashboard/summary?stats=1', tick); // banner + budget + tile numbers in one request
  const status_q = status === 'All' ? '' : status;
  const recent = useFetch(`/dashboard/recent-requests?page=${page}&status=${status_q}`, tick);

  if (summary.loading && !summary.data) return <p>Loading…</p>;
  if (!summary.data) return <Alert variant="danger">Could not load the dashboard: {summary.error}</Alert>;

  const s = summary.data;
  const stats = s.stats;
  const rows = recent.data?.rows ?? [];

  return (
    <>
      <Card className="mb-4 border-0 text-white" style={{ background: 'linear-gradient(135deg, #1e3a5f, #2c5d8a)' }}>
        <Card.Body>
          <h3>Welcome, {s.username}!</h3>
          <p className="mb-0">{s.department_name} — {s.role}</p>
        </Card.Body>
      </Card>

      {isAdmin && stats.pending > 0 && (
        <Alert variant="warning" className="d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>⏳ <strong>{stats.pending}</strong> request{stats.pending === 1 ? ' is' : 's are'} waiting for your review.</span>
          <Link to="/stock" className="btn btn-sm btn-warning">Review requests →</Link>
        </Alert>
      )}

      <div className="row g-3 mb-4">
        <div className="col-6 col-lg-3"><StatTile label="Total requests" value={stats.total} color="#2c5d8a" /></div>
        <div className="col-6 col-lg-3"><StatTile label="Pending" value={stats.pending} color="#f0ad4e" to={isAdmin ? '/stock' : undefined} /></div>
        <div className="col-6 col-lg-3"><StatTile label="Approved (this month)" value={stats.approved_month} color="#198754" /></div>
        <div className="col-6 col-lg-3">
          {isAdmin
            ? <StatTile label="Low-stock items" value={stats.low_stock} color="#dc3545" to="/inventory" />
            : <StatTile label="My requests" value={stats.mine} color="#6f42c1" to="/requests" />}
        </div>
      </div>

      {isAdmin && (
        <div className="row mb-4">
          <div className="col-lg-7 mb-3">
            <Card className="h-100">
              <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Top Requested Items</h5></Card.Header>
              <Card.Body><TopItemsChart /></Card.Body>
            </Card>
          </div>
          <div className="col-lg-5 mb-3">
            <Card className="h-100">
              <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Stock Nearing Threshold</h5></Card.Header>
              <Card.Body><LowStockCard /></Card.Body>
            </Card>
          </div>
        </div>
      )}

      <div className="row mb-4">
        <div className="col-lg-8 mb-3"><BudgetCard title="Department Budget" summary={s} /></div>
        <div className="col-lg-4 mb-3">
          <Card className="h-100">
            <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Quick Info</h5></Card.Header>
            <Card.Body>
              <p><strong>Department:</strong> {s.department_name}</p>
              <p><strong>Role:</strong> {s.role}</p>
              <Link to="/requests" className="btn btn-primary w-100 mt-2">Request Supplies →</Link>
              {isAdmin && <JoinCode />}
            </Card.Body>
          </Card>
        </div>
      </div>

      <PendingCommitments tick={tick} liveStatus={liveStatus} />

      <Card>
        <Card.Header className="text-white d-flex justify-content-between align-items-center flex-wrap gap-2" style={headerStyle}>
          <h5 className="mb-0">Recent Requests</h5>
          <Form.Select
            size="sm"
            style={{ width: 'auto' }}
            aria-label="Filter by status"
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          >
            {STATUS_FILTERS.map((f) => <option key={f} value={f}>{f === 'All' ? 'All statuses' : f}</option>)}
          </Form.Select>
        </Card.Header>
        <Card.Body>
          {recent.error && <Alert variant="danger">Could not load requests: {recent.error}</Alert>}
          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark"><tr><th>Item</th><th>Qty</th><th>Total</th><th>Date</th><th>Status</th></tr></thead>
              <tbody>
                {recent.loading && !recent.data && <tr><td colSpan="5" className="text-center text-muted py-4">Loading…</td></tr>}
                {!recent.loading && rows.length === 0 && (
                  <tr><td colSpan="5" className="text-center text-muted py-4">
                    {status === 'All' ? 'No requests yet.' : `No ${status.toLowerCase()} requests.`}
                  </td></tr>
                )}
                {rows.map((r) => (
                  <tr key={r.request_id}>
                    <td>{r.item_name}</td>
                    <td>{r.quantity_requested}</td>
                    <td>{peso(r.unit_price * r.quantity_requested)}</td>
                    <td>{fmtDate(r.request_date)}</td>
                    <td><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <Pager page={recent.data?.page ?? page} totalPages={recent.data?.total_pages ?? 1} onChange={setPage} />
        </Card.Body>
      </Card>
    </>
  );
}
