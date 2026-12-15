import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Alert, Button, Modal } from 'react-bootstrap';
import AuthCard from '../components/AuthCard.jsx';
import { useAuth } from '../AuthContext.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);

  if (user) return <Navigate to="/" replace />;

  async function handleSubmit(e) {
    e.preventDefault(); // stop the browser's normal form reload
    setError('');
    setBusy(true);
    try {
      await login(email, password); // on success `user` is set and the line above redirects
    } catch (err) {
      setError(err.message);
      setPassword('');
      if (failedAttempts + 1 >= 3) setShowForgot(true); // same as the PHP page: offer help after 3 wrong tries
      setFailedAttempts(failedAttempts + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard subtitle="Sign in to your account">
      {error && <Alert variant="danger" className="py-2">{error}</Alert>}

      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label className="form-label">Email</label>
          <input type="email" className="form-control" placeholder="you@company.com"
                 value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="mb-3">
          <label className="form-label">Password</label>
          <input type="password" className="form-control" placeholder="••••••••"
                 value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <button type="submit" className="btn-auth" disabled={busy}>{busy ? 'Signing in…' : 'Login'}</button>
      </form>

      <p className="text-center mt-3" style={{ fontSize: 13 }}>
        <Link to="/forgot-password">Forgot password?</Link>
      </p>
      <p className="auth-footer">Don&apos;t have an account? <Link to="/signup">Sign Up</Link></p>

      <Modal show={showForgot} onHide={() => setShowForgot(false)} centered>
        <Modal.Header closeButton><Modal.Title>Forgot Password?</Modal.Title></Modal.Header>
        <Modal.Body className="text-center">
          Having trouble signing in? You can reset your password using the email address you registered with.
        </Modal.Body>
        <Modal.Footer className="justify-content-center">
          <Link to="/forgot-password" className="btn btn-primary">Reset my password</Link>
          <Button variant="secondary" onClick={() => setShowForgot(false)}>Close</Button>
        </Modal.Footer>
      </Modal>
    </AuthCard>
  );
}
