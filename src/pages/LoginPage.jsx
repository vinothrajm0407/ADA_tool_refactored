import React, { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, Eye, EyeOff, GitMerge, Lock, Mail, Moon, Sparkles, Sun } from 'lucide-react';
import BrandLogo from '../components/ui/BrandLogo';
import { useApp } from '../context/AppContext';
import '../styles/landing.css';

const features = [
  'Full-site crawling and WCAG 2.1 / 2.2 scoring',
  'AI-generated fixes for every violation',
  'Sprint-over-sprint trend tracking',
];

export default function LoginPage({ dark, toggleDark }) {
  const { navigate, login, postAuthRedirect, setPostAuthRedirect } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(''); setUnverified(false); setResendSent(false); setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (data.error === 'email_not_verified') setUnverified(true);
        else setError(data.error || 'Login failed. Please try again.');
        return;
      }
      login(data.user, data.token, remember);
      navigate(postAuthRedirect || 'dashboard');
      setPostAuthRedirect(null);
    } catch { setError('Unable to reach the server. Please try again.'); }
    finally { setLoading(false); }
  }

  async function handleResend() {
    setResendLoading(true);
    try {
      await fetch('/api/auth/resend-verification', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      setResendSent(true);
    } catch { setResendSent(true); }
    finally { setResendLoading(false); }
  }

  return (
    <div className="auth-page">
      <section className="auth-story" aria-label="AccessZen product overview">
        <div className="story-aurora" aria-hidden="true"><i /><i /><i /></div>
        <div className="story-grid" aria-hidden="true" />
        <header className="story-header">
          <button className="brand-lockup" onClick={() => navigate('landing')} aria-label="Go to home">
            <BrandLogo variant="landing" dark />
          </button>
          <span className="compliance-chip"><Check size={12} aria-hidden="true" /> WCAG 2.1 &amp; 2.2 ready</span>
        </header>

        <div className="story-copy">
          <h1>Make every page<br /><em>work for everyone.</em></h1>
          <p className="story-description">AccessZen turns accessibility from a last-minute check into a continuous advantage for your product team.</p>
          <ul className="feature-list">
            {features.map((feature) => <li key={feature}><span className="feature-icon" aria-hidden="true"><Check size={14} /></span>{feature}</li>)}
          </ul>
        </div>

        <StoryShowcase />

        <p className="story-footer">© 2026 United Techno <span aria-hidden="true">•</span> Built for teams who care about every user.</p>
      </section>

      <main id="main-content" className="auth-panel">
        <button className="theme-toggle" onClick={toggleDark} aria-label="Toggle dark mode">{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
        <div className="form-wrap">
          <button className="back-link" onClick={() => navigate('landing')}><ArrowLeft size={14} aria-hidden="true" /> Back to home</button>
          <h2>Welcome back<span>.</span></h2>
          <p className="form-intro">Sign in to review audits, fix issues, and keep your team moving forward.</p>
          <form onSubmit={handleSubmit} noValidate>
            {error && <div className="form-alert error" role="alert">{error}</div>}
            {unverified && <div className="form-alert warning" role="alert"><strong>Email not verified</strong><span>Please verify your email before signing in.</span>{resendSent ? <b className="success-copy">Verification link sent — check your inbox.</b> : <button type="button" onClick={handleResend} disabled={resendLoading}>{resendLoading ? 'Sending…' : 'Resend verification email'}</button>}</div>}
            <div className="field"><label htmlFor="email">Email address</label><div className="field-control"><Mail size={17} aria-hidden="true" /><input id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" /></div></div>
            <div className="field"><div className="label-row"><label htmlFor="password">Password</label><button type="button" onClick={() => navigate('forgot-password')}>Forgot password?</button></div><div className="field-control"><Lock size={17} aria-hidden="true" /><input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" /><button className="visibility-toggle" type="button" onClick={() => setShowPw(p => !p)} aria-label={showPw ? 'Hide password' : 'Show password'}>{showPw ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></div>
            <label className="remember"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /><span>Keep me signed in</span></label>
            <button className="submit-button" type="submit" disabled={loading}>{loading ? 'Signing in…' : <>Sign in to dashboard <ArrowUpRight size={17} aria-hidden="true" /></>}</button>
          </form>
          <p className="signup-prompt">New to AccessZen? <button onClick={() => navigate('signup')}>Create an account</button></p>
        </div>
      </main>
    </div>
  );
}

const FIXED = [
  { t: 'Images need alt text', n: '/pricing' },
  { t: 'Low contrast on buttons', n: '/features' },
  { t: 'Form field has no label', n: '/contact' },
];

/* Decorative product preview on the dark story panel. */
function StoryShowcase() {
  return (
    <div className="show" aria-hidden="true">
      <div className="show-card show-score">
        <div className="show-ring">
          <svg viewBox="0 0 120 120" width="84" height="84">
            <defs><linearGradient id="shg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5ce1c4" /><stop offset="1" stopColor="#a3a6f2" /></linearGradient></defs>
            <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="10" />
            <circle className="show-arc" cx="60" cy="60" r="50" fill="none" stroke="url(#shg)" strokeWidth="10" strokeLinecap="round" transform="rotate(-90 60 60)" />
          </svg>
          <b>87</b>
        </div>
        <div className="show-score-copy">
          <small>acme.com · live audit</small>
          <strong>Accessibility score</strong>
          <span className="show-up">+14 since last scan</span>
        </div>
      </div>
      <div className="show-card show-issues">
        {FIXED.map((r, i) => (
          <div className="show-row" style={{ '--i': i }} key={r.t}>
            <span className="show-dot" />
            <div><b>{r.t}</b><small>{r.n}</small></div>
            <em><Check size={11} /> Fixed</em>
          </div>
        ))}
      </div>
      <div className="show-card show-merge">
        <span><GitMerge size={14} /></span>
        <div><b>Pull request merged</b><small><Sparkles size={10} /> AI fix · 12 issues resolved</small></div>
      </div>
    </div>
  );
}
