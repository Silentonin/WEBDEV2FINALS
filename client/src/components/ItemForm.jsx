import { useEffect, useState } from 'react';
import { Col, Form, Row } from 'react-bootstrap';
import { api } from '../api.js';

const EMPTY = { item_name: '', category: '', unit_price: '', reorderlvl: '', quantity: '', storage_loc: '', vendor_id: '', shelf_life_days: '' };

// State + saving logic shared by the "Add New Item" card and the "Edit Item" modal.
// Pass an inventory row to edit it, or nothing to add a new item.
export function useItemForm(item) {
  const [form, setForm] = useState(() =>
    item
      ? {
          item_name: item.item_name, category: item.category, unit_price: item.unit_price,
          reorderlvl: item.reorderlvl, quantity: item.quantity_in_stock, storage_loc: item.storage_loc,
          vendor_id: item.vendor_id, shelf_life_days: item.shelf_life_days ?? '',
        }
      : EMPTY
  );
  const [vendors, setVendors] = useState([]);
  const [error, setError] = useState('');

  // The supplier list depends on the chosen category
  useEffect(() => {
    if (!form.category) return;
    api(`/vendors?category=${form.category}`).then((d) => setVendors(d.vendors)).catch(() => {});
  }, [form.category]);

  async function save() {
    setError('');
    try {
      if (item) await api(`/inventory/${item.item_id}`, { method: 'PUT', body: form });
      else await api('/inventory', { method: 'POST', body: form });
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  }

  return { form, setForm, vendors: form.category ? vendors : [], error, save };
}

function Field({ label, children }) {
  return (
    <Col md={6} className="mb-3">
      <Form.Label>{label}</Form.Label>
      {children}
    </Col>
  );
}

export function ItemFields({ f }) {
  const { form, setForm, vendors } = f;
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  return (
    <Row>
      <Field label="Item Name"><Form.Control value={form.item_name} onChange={set('item_name')} placeholder="e.g. Ballpen" required /></Field>
      <Field label="Category">
        <Form.Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value, vendor_id: '' })} required>
          <option value="">Select</option><option>Stationery</option><option>Electronics</option><option>Furniture</option>
        </Form.Select>
      </Field>
      <Field label="Unit Price (₱)"><Form.Control type="number" min="1" step="0.01" value={form.unit_price} onChange={set('unit_price')} required /></Field>
      <Field label="Reorder Level"><Form.Control type="number" min="1" value={form.reorderlvl} onChange={set('reorderlvl')} required /></Field>
      <Field label="Quantity"><Form.Control type="number" min="0" value={form.quantity} onChange={set('quantity')} required /></Field>
      <Field label="Storage Location"><Form.Control value={form.storage_loc} onChange={set('storage_loc')} placeholder="e.g. Cabinet A" required /></Field>
      <Field label="Supplier">
        <Form.Select value={form.vendor_id} onChange={set('vendor_id')} required>
          <option value="">{form.category ? 'Select supplier' : 'Select a category first'}</option>
          {vendors.map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>)}
        </Form.Select>
        <div className="form-text text-muted">
          {form.category ? `Showing ${vendors.length} supplier(s) for ${form.category}.` : 'Please choose a category to see matching suppliers.'}
        </div>
      </Field>
      <Field label="Shelf Life (days)"><Form.Control type="number" min="0" value={form.shelf_life_days} onChange={set('shelf_life_days')} placeholder="Leave empty or 0 for no expiry" /></Field>
    </Row>
  );
}
