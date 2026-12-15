import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from 'react-bootstrap';
import AuthCard from '../components/AuthCard.jsx';
import { api } from '../api.js';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api('/auth/forgot-password', { method: 'POST', body: { email } });
      setMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard subtitle="Reset your password">
      {error && <Alert variant="danger" className="py-2">{error}</Alert>}
      {message ? (
        <Alert variant="success" className="py-2">{message}</Alert>
      ) : (
        <form onSubmit={handleSubmit}>
          <p style={{ fontSize: 13, color: '#555' }}>Enter your registered email and we will send you a link to choose a new password.</p>
          <div className="mb-3">
            <label className="form-label">Email</label>
            <input type="email" className="form-control" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <button type="submit" className="btn-auth" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
      <p className="auth-footer"><Link to="/login">Back to login</Link></p>
    </AuthCard>
  );
}
