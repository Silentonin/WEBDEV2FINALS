import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Table } from 'react-bootstrap';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import AddItemCard from '../components/AddItemCard.jsx';
import EditItemModal from '../components/EditItemModal.jsx';
import Pager from '../components/Pager.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { computedExpiry, fmtDay, peso } from '../format.js';

export default function Inventory() {
  const { user } = useAuth();
  const isAdmin = user.role === 'Admin';

  const [data, setData] = useState({ rows: [], total_pages: 1, total: 0 });
  const [lowStock, setLowStock] = useState([]);
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState('');     // what is typed in the box
  const [categoryText, setCategoryText] = useState('');
  const [filters, setFilters] = useState({ search: '', category: '' }); // what was actually applied
  const [editing, setEditing] = useState(null);         // the row being edited, or null
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page, ...filters });
    setData(await api(`/inventory?${params}`));
    if (isAdmin) setLowStock((await api('/inventory/low-stock')).items);
  }, [page, filters, isAdmin]);

  useEffect(() => {
    load().catch((err) => setMessage({ type: 'danger', text: err.message }));
  }, [load]);

  function applyFilters(e) {
    e.preventDefault();
    setPage(1);
    setFilters({ search: searchText, category: categoryText });
  }

  // Run an admin action, show the result message, then refresh the table
  async function act(fn, okText) {
    try {
      await fn();
      setMessage({ type: 'success', text: okText });
      await load();
    } catch (err) {
      setMessage({ type: 'danger', text: err.message });
    }
  }

  return (
    <>
      <h2 className="mb-4" style={{ color: '#1e3a5f' }}>Inventory Tracking</h2>

      {isAdmin && lowStock.length > 0 && (
        <Alert variant="warning">
          <strong>⚠️ Items nearing reorder threshold:</strong>
          <div className="mt-1 d-flex flex-wrap gap-2">
            {lowStock.map((i) => (
              <span key={i.item_name} className={`badge ${i.at_risk ? 'bg-danger' : 'bg-warning text-dark'}`}>
                {i.item_name} {i.quantity_in_stock} / {i.reorderlvl}
              </span>
            ))}
          </div>
        </Alert>
      )}
      {message && <Alert variant={message.type} dismissible onClose={() => setMessage(null)}>{message.text}</Alert>}

      {isAdmin && <AddItemCard onSaved={(text) => act(async () => {}, text)} />}

      <Form onSubmit={applyFilters} className="mb-3 d-flex gap-2 flex-wrap">
        <Form.Control style={{ maxWidth: 280 }} placeholder="Search items..." value={searchText} onChange={(e) => setSearchText(e.target.value)} />
        <Form.Select style={{ maxWidth: 220 }} value={categoryText} onChange={(e) => setCategoryText(e.target.value)}>
          <option value="">All categories</option><option>Stationery</option><option>Electronics</option><option>Furniture</option>
        </Form.Select>
        <Button type="submit">Search</Button>
        {(filters.search || filters.category) && (
          <Button variant="outline-secondary" onClick={() => { setSearchText(''); setCategoryText(''); setPage(1); setFilters({ search: '', category: '' }); }}>Reset</Button>
        )}
      </Form>

      {(filters.search || filters.category) && (
        <p className="text-muted small mb-3">
          Showing {data.rows.length} of {data.total} matching item(s)
          {filters.search && ` for “${filters.search}”`}{filters.category && ` in ${filters.category}`}.
        </p>
      )}

      <Card>
        <Card.Body>
          <div className="table-responsive">
            <Table striped hover>
              <thead className="table-dark">
                <tr><th>Item</th><th>Category</th><th>Unit Price</th><th>Stock</th><th>Location</th><th>Shelf Life</th><th>Status</th>{isAdmin && <th>Actions</th>}</tr>
              </thead>
              <tbody>
                {data.rows.length === 0 && <tr><td colSpan="8" className="text-center text-muted py-4">No active items found.</td></tr>}
                {data.rows.map((r) => (
                  <tr key={r.item_id}>
                    <td>{r.item_name}</td>
                    <td>{r.category}</td>
                    <td>{peso(r.unit_price)}</td>
                    <td>
                      {r.quantity_in_stock}{' '}
                      {r.quantity_in_stock <= r.reorderlvl
                        ? <span className="badge bg-danger">⚠ Reorder</span>
                        : r.quantity_in_stock <= r.reorderlvl * 1.5 && <span className="badge bg-warning text-dark">Near Threshold</span>}
                    </td>
                    <td>{r.storage_loc}</td>
                    <td>
                      {r.shelf_life_days > 0 ? `${r.shelf_life_days} days` : <span className="text-muted">N/A</span>}
                      {(r.expiry_date || computedExpiry(r)) && (
                        <div className="small text-muted">Expiry: {r.expiry_date ? fmtDay(r.expiry_date) : computedExpiry(r)}</div>
                      )}
                    </td>
                    <td><StatusBadge status={r.status} /></td>
                    {isAdmin && (
                      <td className="text-nowrap">
                        <Button size="sm" variant="warning" className="me-1" onClick={() => setEditing(r)}>Edit</Button>
                        <Button size="sm" variant="danger" className="me-1"
                          onClick={() => window.confirm('Remove this item?') && act(() => api(`/inventory/${r.item_id}`, { method: 'DELETE' }), 'Item removed.')}>Delete</Button>
                        {r.condition_status === 'Broken' ? (
                          <Button size="sm" variant="success" onClick={() => act(() => api(`/inventory/${r.item_id}/condition`, { method: 'PATCH', body: { condition: 'Good' } }), 'Item restored.')}>Restore</Button>
                        ) : (
                          <Button size="sm" variant="secondary" onClick={() => window.confirm('Mark this item as broken?') && act(() => api(`/inventory/${r.item_id}/condition`, { method: 'PATCH', body: { condition: 'Broken' } }), 'Item marked as broken.')}>Mark Broken</Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <Pager page={page} totalPages={data.total_pages} onChange={setPage} />
        </Card.Body>
      </Card>

      <EditItemModal
        item={editing}
        onClose={() => setEditing(null)}
        onSaved={(text) => { setEditing(null); act(async () => {}, text); }}
      />
    </>
  );
}
