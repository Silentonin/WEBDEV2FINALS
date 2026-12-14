import { Alert, Button, Form, Modal } from 'react-bootstrap';
import { ItemFields, useItemForm } from './ItemForm.jsx';

function EditForm({ item, onClose, onSaved }) {
  const f = useItemForm(item);
  async function submit(e) {
    e.preventDefault();
    if (await f.save()) onSaved('Item updated!');
  }
  return (
    <Form onSubmit={submit}>
      <Modal.Header closeButton><Modal.Title>Edit Item</Modal.Title></Modal.Header>
      <Modal.Body>
        {f.error && <Alert variant="danger">{f.error}</Alert>}
        <ItemFields f={f} />
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit">Save Changes</Button>
      </Modal.Footer>
    </Form>
  );
}

// item === null means closed
export default function EditItemModal({ item, onClose, onSaved }) {
  return (
    <Modal show={!!item} onHide={onClose} size="lg">
      {item && <EditForm key={item.item_id} item={item} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}
