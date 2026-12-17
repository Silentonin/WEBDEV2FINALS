import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, ProgressBar, Table } from 'react-bootstrap';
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

function TopItemsChart() {
  const [data, setData] = useState(null);
  useEffect(() => {
    api('/dashboard/top-items').then(setData).catch(() => setData({ labels: [], weekly: [], monthly: [], yearly: [] }));
  }, []);
  if (!data) return <p className="text-muted">Loading chart…</p>;

  return (
    <Bar
      data={{
        labels: data.labels,
        datasets: [
          { label: 'Weekly', data: data.weekly, backgroundColor: '#4a7ebb' },
          { label: 'Monthly', data: data.monthly, backgroundColor: '#c0504d' },
          { label: 'Yearly', data: data.yearly, backgroundColor: '#9bbb59' },
        ],
      }}
      options={{
        indexAxis: 'y',
        responsive: true,
        plugins: { legend: { position: 'right' } },
        scales: {
          x: { stacked: true, beginAtZero: true, title: { display: true, text: 'Quantity Requested' } },
          y: { stacked: true },
        },
      }}
    />
  );
}

function LowStockCard() {
  const [items, setItems] = useState([]);
  useEffect(() => { api('/inventory/low-stock').then((d) => setItems(d.items)).catch(() => {}); }, []);
  if (items.length === 0) return <p className="text-muted mb-0">No items are currently near their reorder threshold.</p>;
  return (
    <ul className="list-unstyled mb-0">
      {items.map((it) => (
        <li key={it.item_name} className="py-2 border-bottom">
          <div className="d-flex justify-content-between">
            <span className="fw-semibold">{it.item_name}</span>
            <span className={it.at_risk ? 'badge bg-danger' : 'badge bg-warning text-dark'}>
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

export default function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [requests, setRequests] = useState({ rows: [], total_pages: 1 });

  const { tick, status } = useLiveBudget(user.department_id);

  useEffect(() => { api('/dashboard/summary').then(setSummary).catch(() => {}); }, [tick]);
  useEffect(() => { api(`/requests?page=${page}`).then(setRequests).catch(() => {}); }, [page, tick]);

  if (!summary) return <p>Loading…</p>;

  return (
    <>
      <Card className="mb-4 border-0 text-white" style={{ background: 'linear-gradient(135deg, #1e3a5f, #2c5d8a)' }}>
        <Card.Body>
          <h3>Welcome, {summary.username}!</h3>
          <p className="mb-0">{summary.department_name} — {summary.role}</p>
        </Card.Body>
      </Card>

      {user.role === 'Admin' && (
        <div className="row mb-4">
          <div className="col-lg-7 mb-3">
            <Card className="h-100">
              <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Top Requested Items — Weekly / Monthly / Yearly</h5></Card.Header>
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
        <div className="col-lg-8 mb-3"><BudgetCard title="Department Budget" summary={summary} /></div>
        <div className="col-lg-4 mb-3">
          <Card className="h-100">
            <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Quick Info</h5></Card.Header>
            <Card.Body>
              <p><strong>Department:</strong> {summary.department_name}</p>
              <p><strong>Role:</strong> {summary.role}</p>
              <Link to="/requests" className="btn btn-primary w-100 mt-2">Request Supplies →</Link>
              {user.role === 'Admin' && <JoinCode />}
            </Card.Body>
          </Card>
        </div>
      </div>

      <PendingCommitments tick={tick} liveStatus={status} />

      <Card>
        <Card.Header className="text-white" style={headerStyle}><h5 className="mb-0">Recent Requests</h5></Card.Header>
        <Card.Body>
          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark"><tr><th>Item</th><th>Qty</th><th>Total</th><th>Date</th><th>Status</th></tr></thead>
              <tbody>
                {requests.rows.length === 0 && <tr><td colSpan="5" className="text-center text-muted py-4">No requests yet.</td></tr>}
                {requests.rows.map((r) => (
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
          <Pager page={page} totalPages={requests.total_pages} onChange={setPage} />
        </Card.Body>
      </Card>
    </>
  );
}
