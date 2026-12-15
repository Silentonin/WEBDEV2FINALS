import { useEffect, useState } from 'react';
import { Button } from 'react-bootstrap';
import { api } from '../api.js';

// Shown to admins on the dashboard: the code their team types when signing up.
export default function JoinCode() {
  const [code, setCode] = useState(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    api('/admin/join-code').then((d) => setCode(d.join_code)).catch((err) => setNote(err.message));
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setNote('Copied!');
    } catch {
      setNote('Could not copy. Select the code and copy it by hand.');
    }
  }

  async function regenerate() {
    const ok = window.confirm(
      'Generate a new join code?\n\nThe old code stops working immediately. People who already have an account are not affected.'
    );
    if (!ok) return;
    try {
      const d = await api('/admin/join-code/regenerate', { method: 'POST' });
      setCode(d.join_code);
      setNote('New code generated. Share it with your team.');
    } catch (err) {
      setNote(err.message);
    }
  }

  return (
    <div className="border-top pt-3 mt-3">
      <strong>Department Join Code</strong>
      <div className="d-flex align-items-center gap-2 my-2">
        <code className="fs-5 px-2 py-1 bg-light border rounded">{code ?? '…'}</code>
        <Button size="sm" variant="outline-primary" onClick={copy} disabled={!code}>Copy</Button>
      </div>
      <Button size="sm" variant="outline-danger" onClick={regenerate} disabled={!code}>Regenerate</Button>
      <div className="small text-muted mt-1">New employees enter this code at signup. Regenerate it if it leaks.</div>
      {note && <div className="small mt-1">{note}</div>}
    </div>
  );
}
