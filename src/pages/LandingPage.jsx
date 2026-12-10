import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight, BarChart2, Check, Clock, Code, Code2, FileCode, GitBranch, Globe, Keyboard,
  Link2, Loader2, Mail, Monitor, Moon, Pause, Play, RotateCcw, Search, ShieldCheck,
  Sparkles, Sun, Terminal, TrendingUp, Wand2, Zap,
} from 'lucide-react';
import BrandLogo from '../components/ui/BrandLogo';
import { useApp } from '../context/AppContext';
import CrawlPreview from '../components/ui/CrawlPreview';
import AIFixPreview from '../components/ui/AIFixPreview';
import ScoreTrendPreview from '../components/ui/ScoreTrendPreview';
import '../styles/landing.css';

/* ─── Static data ─── */
const STEPS = [
  { icon: Link2, num: '01', title: 'Enter your website URL', desc: 'Paste any URL: homepage, staging or production. AccessZen works on any reachable site with no setup.' },
  { icon: Search, num: '02', title: 'Crawl and analyze every page', desc: 'Every page is discovered and tested against WCAG 2.1 and 2.2, not just the one you typed.' },
  { icon: Zap, num: '03', title: 'Review results and fix issues', desc: 'A report sorted by severity. Each issue has its WCAG criterion and a code fix ready to ship.' },
];

const CHECKS = ['Color contrast', 'Keyboard navigation', 'ARIA roles', 'Form labels', 'Focus order', 'Alt text', 'Heading structure', 'Skip links', 'Landmarks', 'Link names', 'Touch targets', 'Reduced motion'];

const CRAWL_URLS = ['/', '/pricing', '/features', '/blog', '/docs', '/contact', '/login', '/about'];

const INTEGRATIONS = [
  { icon: Code,      label: 'REST API',        desc: 'Programmatic access to all scan data', available: true  },
  { icon: GitBranch, label: 'GitHub Actions',  desc: 'Automated PR accessibility checks',    available: true  },
  { icon: Clock,     label: 'Scheduled scans', desc: 'Daily and weekly auto-monitoring',     available: true  },
  { icon: Mail,      label: 'Email reports',   desc: 'Crawl reports and alerts by email',    available: true  },
  { icon: Zap,       label: 'Slack & Teams',   desc: 'Scan reports posted to your channels', available: true  },
  { icon: Terminal,  label: 'CLI tool',        desc: 'Scan from any shell or script',        available: false },
  { icon: FileCode,  label: 'SARIF export',    desc: 'Upload results to GitHub Security',    available: false },
  { icon: Monitor,   label: 'Multi-viewport',  desc: 'Mobile, tablet and desktop testing',   available: false },
];

const STATS = [
  { to: 50, label: 'Pages per site crawl' },
  { to: 4, label: 'Severity levels' },
  { to: 3, label: 'Frameworks for fixes' },
  { to: 2.2, dec: 1, label: 'WCAG version covered' },
];

/* ─── Motion helpers ─── */
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function useInView(threshold = 0.18) {
  const ref = useRef(null);
  const [inView, setInView] = useState(() => reducedMotion() || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (inView || !ref.current) return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setInView(true); io.disconnect(); }
    }, { threshold });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [inView, threshold]);
  return [ref, inView];
}

/* Fades/rises its children in when scrolled into view. */
function Reveal({ as: Tag = 'div', delay = 0, className = '', style, children, ...rest }) {
  const [ref, inView] = useInView();
  return (
    <Tag ref={ref} className={`lp-rv ${inView ? 'is-in' : ''} ${className}`} style={{ '--rv-d': `${delay}ms`, ...style }} {...rest}>
      {children}
    </Tag>
  );
}

function CountUp({ to, decimals = 0, duration = 1400 }) {
  const [ref, inView] = useInView(0.4);
  const [val, setVal] = useState(reducedMotion() ? to : 0);
  useEffect(() => {
    if (!inView || reducedMotion()) { if (inView) setVal(to); return undefined; }
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      setVal(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to, duration]);
  return <span ref={ref}>{val.toFixed(decimals)}</span>;
}

function SectionHead({ kicker, title, sub }) {
  return (
    <Reveal className="lp-head">
      <span className="lp-kicker">{kicker}</span>
      <h2 className="lp-h2">{title}</h2>
      {sub && <p className="lp-sub">{sub}</p>}
    </Reveal>
  );
}

function Bullet({ children }) {
  return <li><i><Check size={13} aria-hidden="true" /></i><span>{children}</span></li>;
}

/* ─── Hero demo: a mock page gets scanned, then its issues fixed ─── */
const BASE_SCORE = 54;
const ISSUES = [
  { id: 'contrast', label: 'Low-contrast text', rule: 'color-contrast', sev: 'Serious', gain: 10, fix: 'Darkened text to 7.4:1' },
  { id: 'alt', label: 'Image has no alt text', rule: 'image-alt', sev: 'Critical', gain: 9, fix: 'Added "Team reviewing a report"' },
  { id: 'label', label: 'Form field has no label', rule: 'label', sev: 'Serious', gain: 9, fix: 'Linked label "Work email"' },
  { id: 'button', label: 'Button has no name', rule: 'button-name', sev: 'Critical', gain: 10, fix: 'Named it "Search"' },
];

function useTweened(target, ms = 650) {
  const [val, setVal] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    if (reducedMotion()) { setVal(target); cur.current = target; return undefined; }
    const start = performance.now();
    const from = cur.current;
    const iv = setInterval(() => {
      const p = Math.min(1, Math.max(0, (performance.now() - start) / ms));
      const v = from + (target - from) * (1 - Math.pow(1 - p, 3));
      setVal(v); cur.current = v;
      if (p >= 1) clearInterval(iv);
    }, 16);
    const done = setTimeout(() => { setVal(target); cur.current = target; }, ms + 60);
    return () => { clearInterval(iv); clearTimeout(done); };
  }, [target, ms]);
  return Math.round(val);
}

function Pin({ n, fixed, on, hot, className }) {
  return (
    <span className={`hd-pin ${className} ${on ? 'is-on' : ''} ${fixed ? 'is-fixed' : ''} ${hot ? 'is-hot' : ''}`}>
      {fixed ? <Check size={10} /> : n}
    </span>
  );
}

function HeroDemo() {
  const [fixed, setFixed] = useState([]);
  const [scanned, setScanned] = useState(false);
  const [hot, setHot] = useState(null);
  const touched = useRef(false);
  const score = useTweened(BASE_SCORE + ISSUES.filter(i => fixed.includes(i.id)).reduce((s, i) => s + i.gain, 0));
  const allFixed = fixed.length === ISSUES.length;

  useEffect(() => {
    if (reducedMotion()) { setScanned(true); return undefined; }
    const timers = [setTimeout(() => setScanned(true), 1700)];
    ISSUES.forEach((issue, i) => {
      timers.push(setTimeout(() => {
        if (!touched.current) setFixed(f => (f.includes(issue.id) ? f : [...f, issue.id]));
      }, 3600 + i * 1100));
    });
    return () => timers.forEach(clearTimeout);
  }, []);

  const toggle = useCallback((id) => {
    touched.current = true;
    setFixed(f => (f.includes(id) ? f.filter(x => x !== id) : [...f, id]));
  }, []);
  const fixAll = () => { touched.current = true; setFixed(ISSUES.map(i => i.id)); };
  const replay = () => { touched.current = true; setFixed([]); };
  const is = (id) => fixed.includes(id);
  const r = 46;
  const circ = 2 * Math.PI * r;

  return (
    <section className="hd" aria-label="Interactive demo: scan a page and fix its accessibility issues">
      <div className="hd-browser" aria-hidden="true">
        <div className="hd-bar"><i /><i /><i /><span>acme.com/pricing</span></div>
        <div className={`hd-page ${scanned ? 'is-scanned' : ''}`}>
          <div className="hd-beam" />
          <div className="hd-nav"><b>acme</b><span /><span /><span /></div>
          <h3 className={`hd-h ${is('contrast') ? 'is-fixed' : ''}`}>
            Plans that grow with your team
            <Pin n={1} fixed={is('contrast')} on={scanned} hot={hot === 'contrast'} className="hd-pin-text" />
          </h3>
          <p className={`hd-sub ${is('contrast') ? 'is-fixed' : ''}`}>Simple pricing, no surprises. Cancel any time.</p>
          <div className="hd-row">
            <div className={`hd-img ${is('alt') ? 'is-fixed' : ''}`}>
              <svg viewBox="0 0 120 84" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
                <rect width="120" height="84" fill="#d6e8e4" />
                <circle cx="42" cy="32" r="11" fill="#16705f" />
                <path d="M20 84c1-20 11-28 22-28s21 8 22 28z" fill="#16705f" />
                <circle cx="82" cy="36" r="9" fill="#5b5fc7" />
                <path d="M64 84c1-16 8-22 18-22s17 6 18 22z" fill="#5b5fc7" />
              </svg>
              <em>alt: Team reviewing a report</em>
              <Pin n={2} fixed={is('alt')} on={scanned} hot={hot === 'alt'} className="hd-pin-img" />
            </div>
            <div className="hd-form">
              <span className={`hd-label ${is('label') ? 'is-fixed' : ''}`}>Work email</span>
              <div className="hd-field">
                you@company.com
                <Pin n={3} fixed={is('label')} on={scanned} hot={hot === 'label'} className="hd-pin-field" />
              </div>
              <div className="hd-actions">
                <span className="hd-cta">Start free</span>
                <span className="hd-icon-btn">
                  <Search size={13} />
                  <em className={is('button') ? 'is-fixed' : ''}>Search</em>
                  <Pin n={4} fixed={is('button')} on={scanned} hot={hot === 'button'} className="hd-pin-btn" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="hd-panel">
        <div className="hd-score">
          <div className="hd-ring">
            <svg viewBox="0 0 110 110" width="92" height="92" aria-hidden="true">
              <circle cx="55" cy="55" r={r} fill="none" stroke="var(--line)" strokeWidth="9" />
              <circle cx="55" cy="55" r={r} fill="none" stroke={allFixed ? 'var(--acc2)' : 'var(--c-ser)'} strokeWidth="9" strokeLinecap="round"
                strokeDasharray={circ} strokeDashoffset={circ * (1 - score / 100)} transform="rotate(-90 55 55)" className="hd-arc" />
            </svg>
            <b>{score}</b>
          </div>
          <div className="hd-score-copy">
            <p className="hd-kicker">{scanned ? 'Accessibility score' : 'Scanning…'}</p>
            <p className="hd-status" role="status" aria-live="polite">
              {scanned ? (allFixed ? 'All issues fixed' : `${ISSUES.length - fixed.length} of ${ISSUES.length} issues open`) : 'Checking 4 rules'}
            </p>
            <div className="hd-btns">
              {allFixed ? (
                <button type="button" className="hd-btn hd-btn-ghost" onClick={replay}><RotateCcw size={13} aria-hidden="true" /> Replay</button>
              ) : (
                <button type="button" className="hd-btn hd-btn-solid" onClick={fixAll} disabled={!scanned}><Sparkles size={13} aria-hidden="true" /> Fix all with AI</button>
              )}
            </div>
          </div>
        </div>
        <ul className="hd-issues">
          {ISSUES.map((issue, i) => {
            const done = is(issue.id);
            return (
              <li key={issue.id} className={`hd-issue ${done ? 'is-fixed' : ''} ${scanned ? 'is-shown' : ''}`} style={{ '--i': i }}
                onMouseEnter={() => setHot(issue.id)} onMouseLeave={() => setHot(null)}>
                <span className="hd-num" aria-hidden="true">{done ? <Check size={12} /> : i + 1}</span>
                <span className="hd-issue-copy">
                  <b>{issue.label}</b>
                  <small>{done ? issue.fix : `${issue.sev} · ${issue.rule}`}</small>
                </span>
                <button type="button" className="hd-fix" aria-pressed={done} disabled={!scanned}
                  onFocus={() => setHot(issue.id)} onBlur={() => setHot(null)} onClick={() => toggle(issue.id)}
                  aria-label={`${done ? 'Undo fix for' : 'Fix'} ${issue.label}`}>
                  {done ? 'Undo' : 'Fix'}
                </button>
              </li>
            );
          })}
        </ul>
        {!scanned && <p className="hd-scan-note"><Loader2 size={13} aria-hidden="true" /> Scanning the page…</p>}
      </div>
    </section>
  );
}

/* ─── Sign-in prompt for protected CTAs ─── */
function AuthRequiredModal({ onLogin, onSignup, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="lp-modal-bg" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="lp-auth-title" className="lp-modal" onClick={e => e.stopPropagation()}>
        <div className="lp-modal-ico"><ShieldCheck size={24} aria-hidden="true" /></div>
        <h2 id="lp-auth-title">Sign in to continue</h2>
        <p>Sign in or create an account to open AccessZen.</p>
        <button onClick={onLogin} className="lp-btn lp-btn-primary lp-btn-lg">Sign in</button>
        <button onClick={onSignup} className="lp-btn lp-btn-ghost lp-btn-lg">Create account</button>
      </div>
    </div>
  );
}

/* ─── Page ─── */
export default function LandingPage({ onOpenApp, dark, toggleDark }) { // eslint-disable-line no-unused-vars
  const { navigate, isAuthenticated, setPostAuthRedirect } = useApp();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  function handleProtectedCta(destination) {
    if (isAuthenticated) {
      navigate(destination === 'scan' ? 'new-scan' : 'dashboard');
    } else {
      setPostAuthRedirect(destination === 'scan' ? 'new-scan' : null);
      setShowAuthModal(true);
    }
  }

  // Spotlight that follows the pointer across feature cards
  const onBentoMove = (e) => {
    const card = e.target.closest?.('.lp-card');
    if (!card) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - box.left}px`);
    card.style.setProperty('--my', `${e.clientY - box.top}px`);
  };

  return (
    <div className={`lp min-h-screen ${paused ? 'lp-paused' : ''}`}>
      {/* Skip to main content — WCAG 2.4.1 */}
      <a href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-teal focus:text-white focus:rounded-lg focus:text-sm focus:font-semibold">
        Skip to main content
      </a>

      <header className={`lp-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="lp-nav-inner">
          <div className="lp-brand">
            <a href="#top" aria-label="AccessZen home"><BrandLogo variant="landing" byline={false} /></a>
            <img src="/united-techno-logo.png" alt="United Techno" className="lp-company-logo" />
          </div>
          <nav aria-label="Main navigation" className="lp-nav-links">
            <a href="#how-it-works">How it works</a>
            <a href="#features">Features</a>
            <a href="#why-accesszen">Why AccessZen</a>
            <a href="#integrations">Integrations</a>
          </nav>
          <div className="lp-nav-actions">
            <button type="button" onClick={toggleDark} aria-label="Toggle dark mode" className="lp-icon-btn">
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            {isAuthenticated ? (
              <button onClick={() => navigate('dashboard')} className="lp-btn lp-btn-primary">Launch app</button>
            ) : (
              <>
                <button onClick={() => navigate('login')} className="lp-btn lp-btn-ghost">Log in</button>
                <button onClick={() => navigate('signup')} className="lp-btn lp-btn-primary">Sign up</button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {/* HERO */}
        <section id="top" aria-label="Hero" className="lp-hero">
          <div className="lp-aurora" aria-hidden="true"><i /><i /><i /></div>
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-copy">
              <span className="lp-pill"><b><Sparkles size={11} aria-hidden="true" /> New</b> AI code fixes for every violation</span>
              <h1 className="lp-h1">Find and <span className="lp-grad">fix accessibility</span> issues across your entire site</h1>
              <p className="lp-lead">AccessZen crawls every page, scores WCAG compliance, tests keyboard navigation and hands developers AI-generated code fixes, all in one platform.</p>
              <div className="lp-cta-row">
                <button onClick={() => handleProtectedCta('scan')} className="lp-btn lp-btn-primary lp-btn-lg">
                  Run audit <ArrowRight size={16} className="lp-arrow" aria-hidden="true" />
                </button>
                <a href="#how-it-works" className="lp-btn lp-btn-ghost lp-btn-lg">See how it works</a>
              </div>
              <div className="lp-trust" aria-label="Highlights">
                <span><Check size={14} aria-hidden="true" /> WCAG 2.1 and 2.2</span>
                <span><Check size={14} aria-hidden="true" /> No setup required</span>
                <span><Check size={14} aria-hidden="true" /> Works on any public URL</span>
              </div>
            </div>
            <HeroDemo />
          </div>
        </section>

        {/* WHAT WE CHECK */}
        <div className="lp-marquee" aria-label="What AccessZen checks">
          <div className="lp-marquee-track">
            {[0, 1].map(copy => (
              <React.Fragment key={copy}>
                {CHECKS.map(c => (
                  <span key={`${copy}-${c}`} aria-hidden={copy === 1 ? 'true' : undefined}>
                    <Check size={13} aria-hidden="true" /> {c}
                  </span>
                ))}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* AT A GLANCE */}
        <section aria-label="At a glance" className="lp-sec" style={{ paddingBottom: 0 }}>
          <div className="lp-wrap lp-stats">
            {STATS.map((s, i) => (
              <Reveal key={s.label} delay={i * 80} className="lp-stat">
                <b><CountUp to={s.to} decimals={s.dec ?? 0} /></b>
                <span>{s.label}</span>
              </Reveal>
            ))}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how-it-works" aria-label="How it works" className="lp-sec">
          <div className="lp-wrap">
            <SectionHead kicker="How it works" title="From URL to insights in minutes"
              sub="No agents to install, no configuration files. Paste a URL and AccessZen handles the rest." />
            <div className="lp-steps">
              {STEPS.map(({ icon: Icon, num, title, desc }, i) => (
                <Reveal key={num} delay={i * 110} className="lp-step">
                  <span className="lp-step-num" aria-hidden="true">{num}</span>
                  <span className="lp-step-ico"><Icon size={24} aria-hidden="true" /></span>
                  <h3>{title}</h3>
                  <p>{desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* FEATURES */}
        <section id="features" aria-label="Features" className="lp-sec lp-sec-alt">
          <div className="lp-wrap">
            <SectionHead kicker="Features" title="Everything your team needs"
              sub="Find, understand and fix accessibility issues, from the first scan to the shipped fix." />
            <div className="lp-bento" onPointerMove={onBentoMove}>
              <Reveal className="lp-card s6">
                <div className="lp-card-top">
                  <span className="lp-card-ico"><Globe size={22} aria-hidden="true" /></span>
                  <span className="lp-badge">Full-site</span>
                </div>
                <h3>Multi-page crawling</h3>
                <p>Go beyond single-page checks. AccessZen discovers every page on your site and tests each one automatically.</p>
                <div className="lp-vis lp-urls" aria-hidden="true">
                  {CRAWL_URLS.map((u, i) => <span key={u} style={{ animationDelay: `${0.2 + i * 0.12}s` }}>{u}</span>)}
                </div>
              </Reveal>
              <Reveal delay={90} className="lp-card s3" style={{ '--tone': '#b45309' }}>
                <span className="lp-card-ico"><BarChart2 size={22} aria-hidden="true" /></span>
                <h3>Accessibility score</h3>
                <p>One WCAG score for the whole site. See whether you improve or regress sprint over sprint.</p>
              </Reveal>
              <Reveal delay={160} className="lp-card s3" style={{ '--tone': '#5b5fc7' }}>
                <span className="lp-card-ico"><Keyboard size={22} aria-hidden="true" /></span>
                <h3>Keyboard testing</h3>
                <p>Validate focus order, detect focus traps and verify skip links across every flow.</p>
              </Reveal>
              <Reveal className="lp-card s3" style={{ '--tone': '#16705f' }}>
                <span className="lp-card-ico"><TrendingUp size={22} aria-hidden="true" /></span>
                <h3>Trend analytics</h3>
                <p>Visualise accessibility health over time and see where regressions appeared.</p>
              </Reveal>
              <Reveal delay={90} className="lp-card s3" style={{ '--tone': '#dc2626' }}>
                <span className="lp-card-ico"><ShieldCheck size={22} aria-hidden="true" /></span>
                <h3>Regression detection</h3>
                <p>Any page that used to pass and now fails is flagged on every scan.</p>
              </Reveal>
              <Reveal delay={160} className="lp-card s6" style={{ '--tone': '#a855f7' }}>
                <div className="lp-card-top">
                  <span className="lp-card-ico"><Wand2 size={22} aria-hidden="true" /></span>
                  <span className="lp-badge">AI-powered</span>
                </div>
                <h3>AI fix suggestions</h3>
                <p>Every violation comes with a code fix in HTML, React or Vue. Fix issues in minutes, not days.</p>
                <pre className="lp-vis lp-code" aria-hidden="true"><code>
                  <span className="rm">{'- <button><svg … /></button>'}</span>{'\n'}
                  <span className="ad">{'+ <button aria-label="Close dialog">'}</span>{'\n'}
                  <span className="ad">{'+   <svg aria-hidden="true" … />'}</span>
                </code></pre>
              </Reveal>
            </div>
          </div>
        </section>

        {/* SPOTLIGHT: CRAWLING */}
        <section aria-label="Multi-page crawling" className="lp-sec">
          <div className="lp-wrap lp-split">
            <Reveal>
              <span className="lp-kicker">Site-wide scanning</span>
              <h2 className="lp-h2">Scan your entire site, not just one page</h2>
              <p className="lp-sub">AccessZen discovers every page, tests each against WCAG 2.1 and 2.2, and groups results by severity so your team knows where to focus.</p>
              <ul className="lp-list">
                <Bullet>Discovers pages automatically, no sitemap required</Bullet>
                <Bullet>Tests every page against WCAG 2.1 and 2.2 criteria</Bullet>
                <Bullet>Real-time progress as each page is scanned</Bullet>
                <Bullet>Per-page scores and issue counts in one report</Bullet>
              </ul>
            </Reveal>
            <Reveal delay={120} className="lp-frame" aria-hidden="true"><CrawlPreview /></Reveal>
          </div>
        </section>

        {/* SPOTLIGHT: AI FIXES */}
        <section aria-label="AI fix suggestions" className="lp-sec lp-sec-alt">
          <div className="lp-wrap lp-split flip">
            <Reveal>
              <span className="lp-kicker">AI-powered remediation</span>
              <h2 className="lp-h2">From violation to fix in seconds</h2>
              <p className="lp-sub">AccessZen does not just tell you what is broken. For each violation, AI writes a ready-to-use fix in your framework. Review it, copy it, ship it.</p>
              <ul className="lp-list">
                <Bullet>Framework-specific fixes for HTML, React and Vue</Bullet>
                <Bullet>Each fix mapped to its WCAG success criterion</Bullet>
                <Bullet>Explains why the issue matters to real users</Bullet>
                <Bullet>Copy to clipboard and paste into your codebase</Bullet>
              </ul>
            </Reveal>
            <Reveal delay={120} className="lp-frame" aria-hidden="true"><AIFixPreview /></Reveal>
          </div>
        </section>

        {/* SPOTLIGHT: TRENDS */}
        <section aria-label="Accessibility score trend" className="lp-sec">
          <div className="lp-wrap lp-split">
            <Reveal>
              <span className="lp-kicker">Trend analytics</span>
              <h2 className="lp-h2">Track your accessibility health over time</h2>
              <p className="lp-sub">A single score shows where your site stands today. Sprint-level trends show whether you are improving or regressing, site-wide and per page.</p>
              <ul className="lp-list">
                <Bullet>One compliance score aggregated across all pages</Bullet>
                <Bullet>Sprint-over-sprint trend tracking with charts</Bullet>
                <Bullet>Regression alerts when passing pages start failing</Bullet>
                <Bullet>Exportable reports for compliance and stakeholders</Bullet>
              </ul>
            </Reveal>
            <Reveal delay={120} className="lp-frame" aria-hidden="true"><ScoreTrendPreview /></Reveal>
          </div>
        </section>

        {/* WHY AXIVUE */}
        <section id="why-accesszen" aria-label="Why AccessZen" className="lp-sec lp-sec-alt">
          <div className="lp-wrap">
            <SectionHead kicker="Why AccessZen" title="One platform for your full accessibility workflow"
              sub="Site-wide scanning, scoring, keyboard testing, trends and AI fixes, so there is always a clear path from issue to resolution." />
            <div className="lp-why">
              <Reveal className="lp-why-card lp-why-a">
                <span className="lp-why-ico"><Code2 size={22} aria-hidden="true" /></span>
                <h3>Developer first</h3>
                <p>Paste a URL, get results in minutes. Webhooks, SARIF export and CI/CD integration run AccessZen inside your existing workflow.</p>
              </Reveal>
              <Reveal delay={110} className="lp-why-card lp-why-b">
                <span className="lp-why-ico"><ShieldCheck size={22} aria-hidden="true" /></span>
                <h3>WCAG 2.1 and 2.2 complete</h3>
                <p>Every rule maps to a success criterion, with Critical, Serious, Moderate and Minor severities from contrast to keyboard traps.</p>
              </Reveal>
              <Reveal delay={220} className="lp-why-card lp-why-c">
                <span className="lp-why-ico"><Zap size={22} aria-hidden="true" /></span>
                <h3>Actionable insights</h3>
                <p>Each issue lists its criterion, impacted elements, severity and a code fix. Your team ships the fix, not just the finding.</p>
              </Reveal>
            </div>
          </div>
        </section>

        {/* INTEGRATIONS */}
        <section id="integrations" aria-label="Integrations" className="lp-sec">
          <div className="lp-wrap">
            <SectionHead kicker="Integrations" title="Fits inside your existing workflow"
              sub="AccessZen works alongside the tools your team already uses. Here is what is live and what is next." />
            <div className="lp-int">
              {INTEGRATIONS.map(({ icon: Icon, label, desc, available }, i) => (
                <Reveal key={label} delay={(i % 4) * 70} className={`lp-int-card ${available ? '' : 'soon'}`}>
                  <span className="lp-int-ico"><Icon size={20} aria-hidden="true" /></span>
                  <b>{label}{!available && <em>Soon</em>}</b>
                  <p>{desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* CALL TO ACTION */}
        <section aria-label="Call to action" className="lp-sec" style={{ paddingTop: 0 }}>
          <div className="lp-wrap">
            <Reveal className="lp-cta">
              <h2>Ready to build a more accessible web?</h2>
              <p>AccessZen scans your whole site and delivers a full report, per-page scores and AI code fixes in minutes.</p>
              <div className="lp-cta-row">
                <button onClick={() => handleProtectedCta('scan')} className="lp-btn lp-btn-primary lp-btn-lg">
                  Run audit <ArrowRight size={16} className="lp-arrow" aria-hidden="true" />
                </button>
                <button onClick={() => handleProtectedCta('app')} className="lp-btn lp-btn-ghost lp-btn-lg">Launch app</button>
              </div>
              <small>No setup required. Works on any public URL.</small>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <div className="lp-brand">
            <BrandLogo variant="landing" byline={false} />
            <img src="/united-techno-logo.png" alt="United Techno" className="lp-company-logo" />
          </div>
          <p>&copy; {new Date().getFullYear()} United Techno. All rights reserved.</p>
        </div>
      </footer>

      <button type="button" className="lp-pause" aria-pressed={paused} onClick={() => setPaused(p => !p)}>
        {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        {paused ? 'Resume motion' : 'Pause motion'}
      </button>

      {showAuthModal && (
        <AuthRequiredModal
          onClose={() => setShowAuthModal(false)}
          onLogin={() => { setShowAuthModal(false); navigate('login'); }}
          onSignup={() => { setShowAuthModal(false); navigate('signup'); }}
        />
      )}
    </div>
  );
}
