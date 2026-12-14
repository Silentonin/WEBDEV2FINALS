import { useEffect } from 'react';

// The centered white card used by the login and signup pages
export default function AuthCard({ subtitle, children }) {
  useEffect(() => {
    document.body.classList.add('auth-page'); // userlogin.css styles body.auth-page
    return () => document.body.classList.remove('auth-page');
  }, []);

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="auth-header">
          <h2>Supplify</h2>
          <p>{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
