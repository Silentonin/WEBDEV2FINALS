import { useState } from 'react';
import { Alert, Button, Card, Form } from 'react-bootstrap';
import { ItemFields, useItemForm } from './ItemForm.jsx';

// The "Add New Item" card at the top of the inventory page (admins only)
function AddItemForm({ onSaved }) {
  const f = useItemForm(null);
  async function submit(e) {
    e.preventDefault();
    if (await f.save()) onSaved('Item added!');
  }
  return (
    <Form onSubmit={submit}>
      {f.error && <Alert variant="danger">{f.error}</Alert>}
      <ItemFields f={f} />
      <Button type="submit">Add Item</Button>
    </Form>
  );
}

export default function AddItemCard({ onSaved }) {
  const [formKey, setFormKey] = useState(0); // changing the key gives a fresh, empty form after saving
  return (
    <Card className="mb-4">
      <Card.Header className="text-white" style={{ backgroundColor: '#1e3a5f' }}><h5 className="mb-0">Add New Item</h5></Card.Header>
      <Card.Body>
        <AddItemForm key={formKey} onSaved={(text) => { setFormKey(formKey + 1); onSaved(text); }} />
      </Card.Body>
    </Card>
  );
}
