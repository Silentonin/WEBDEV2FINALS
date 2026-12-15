// Password + Confirm Password with the live hints (used by Signup and Reset Password)
export default function PasswordFields({ password, confirm, onPassword, onConfirm, label = 'Password' }) {
  const missing = [];
  if (password.length < 8) missing.push('at least 8 characters');
  if (!/[A-Z]/.test(password)) missing.push('one uppercase letter');
  if (!/[\W_]/.test(password)) missing.push('one special character');

  return (
    <>
      <div className="mb-3">
        <label className="form-label">{label}</label>
        <input type="password" className="form-control" value={password} onChange={(e) => onPassword(e.target.value)} required />
        {password && (
          <div style={{ fontSize: 12, marginTop: 4, color: missing.length ? '#dc3545' : '#198754' }}>
            {missing.length ? `Still needs: ${missing.join(', ')}.` : '✓ Password looks good!'}
          </div>
        )}
      </div>
      <div className="mb-3">
        <label className="form-label">Confirm Password</label>
        <input type="password" className="form-control" value={confirm} onChange={(e) => onConfirm(e.target.value)} required />
        {confirm && (
          <div style={{ fontSize: 12, marginTop: 4, color: password === confirm ? '#198754' : '#dc3545' }}>
            {password === confirm ? '✓ Passwords match.' : 'Passwords do not match.'}
          </div>
        )}
      </div>
    </>
  );
}
