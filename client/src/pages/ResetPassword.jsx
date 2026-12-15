import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from 'react-bootstrap';
import AuthCard from '../components/AuthCard.jsx';
import PasswordFields from '../components/PasswordFields.jsx';
import { api } from '../api.js';

export default function ResetPassword() {
  const token = useSearchParams()[0].get('token') ?? ''; // the ?token=... part of the link in the email
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, password, confirm_password: confirm } });
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AuthCard subtitle="Choose a new password">
      {done ? (
        <>
          <Alert variant="success" className="py-2">Your password has been changed.</Alert>
          <Link to="/login" className="btn-auth text-center text-decoration-none d-block" style={{ lineHeight: '42px' }}>Go to login</Link>
        </>
      ) : !token ? (
        <>
          <Alert variant="danger" className="py-2">This reset link is incomplete. Please use the link from your email, or request a new one.</Alert>
          <p className="auth-footer"><Link to="/forgot-password">Request a new link</Link></p>
        </>
      ) : (
        <>
          {error && <Alert variant="danger" className="py-2">{error}</Alert>}
          <form onSubmit={handleSubmit}>
            <PasswordFields label="New Password" password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
            <button type="submit" className="btn-auth">Change password</button>
          </form>
          <p className="auth-footer"><Link to="/forgot-password">Need a new link?</Link></p>
        </>
      )}
    </AuthCard>
  );
}
