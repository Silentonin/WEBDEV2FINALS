import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from 'react-bootstrap';
import AuthCard from '../components/AuthCard.jsx';
import { api } from '../api.js';

const DEPARTMENTS = ['IT', 'HR', 'Finance', 'Operations', 'Sales'];

export default function Signup() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', email: '', password: '', confirm_password: '', dept_group: '' });
  const [error, setError] = useState('');
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  // Live password hints (computed on every render; no extra state needed)
  const missing = [];
  if (form.password.length < 8) missing.push('at least 8 characters');
  if (!/[A-Z]/.test(form.password)) missing.push('one uppercase letter');
  if (!/[\W_]/.test(form.password)) missing.push('one special character');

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
        <div className="mb-3">
          <label className="form-label">Password</label>
          <input type="password" className="form-control" value={form.password} onChange={set('password')} required />
          {form.password && (
            <div style={{ fontSize: 12, marginTop: 4, color: missing.length ? '#dc3545' : '#198754' }}>
              {missing.length ? `Still needs: ${missing.join(', ')}.` : '✓ Password looks good!'}
            </div>
          )}
        </div>
        <div className="mb-3">
          <label className="form-label">Confirm Password</label>
          <input type="password" className="form-control" value={form.confirm_password} onChange={set('confirm_password')} required />
          {form.confirm_password && (
            <div style={{ fontSize: 12, marginTop: 4, color: form.password === form.confirm_password ? '#198754' : '#dc3545' }}>
              {form.password === form.confirm_password ? '✓ Passwords match.' : 'Passwords do not match.'}
            </div>
          )}
        </div>
        <div className="mb-3">
          <label className="form-label">Department</label>
          <select className="form-select" value={form.dept_group} onChange={set('dept_group')} required>
            <option value="">Select Department</option>
            {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <button type="submit" className="btn-auth">Register</button>
      </form>
      <p className="auth-footer">Already have an account? <Link to="/login">Login</Link></p>
    </AuthCard>
  );
}
