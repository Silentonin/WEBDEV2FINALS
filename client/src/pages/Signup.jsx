import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from 'react-bootstrap';
import AuthCard from '../components/AuthCard.jsx';
import PasswordFields from '../components/PasswordFields.jsx';
import { api } from '../api.js';

export default function Signup() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', email: '', password: '', confirm_password: '', join_code: '' });
  const [error, setError] = useState('');
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/auth/signup', { method: 'POST', body: form });
      navigate('/login');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AuthCard subtitle="Create your account">
      {error && <Alert variant="danger" className="py-2">{error}</Alert>}
      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label className="form-label">Username</label>
          <input className="form-control" value={form.username} onChange={set('username')} required />
        </div>
        <div className="mb-3">
          <label className="form-label">Email</label>
          <input type="email" className="form-control" value={form.email} onChange={set('email')} required />
        </div>
        <PasswordFields
          password={form.password}
          confirm={form.confirm_password}
          onPassword={(v) => setForm({ ...form, password: v })}
          onConfirm={(v) => setForm({ ...form, confirm_password: v })}
        />
        <div className="mb-3">
          <label className="form-label">Department Join Code</label>
          <input className="form-control" placeholder="XXXX-XXXX" value={form.join_code} onChange={set('join_code')} required />
          <div className="form-text" style={{ fontSize: 12 }}>Ask your department admin for the code.</div>
        </div>
        <button type="submit" className="btn-auth">Register</button>
      </form>
      <p className="auth-footer">Already have an account? <Link to="/login">Login</Link></p>
    </AuthCard>
  );
}
