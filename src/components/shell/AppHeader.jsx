import { useState, useRef, useEffect } from 'react';
import { Menu, LogOut, ChevronDown, ChevronRight, Search, Sun, Moon } from 'lucide-react';
import JobsBell from './JobsBell';
import { openPalette } from './CommandPalette';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../utils/theme';
import BrandLogo from '../ui/BrandLogo';

// Every activePage App.jsx can route to needs an entry here, or the breadcrumb says "Dashboard".
export const pageTitles = {
  dashboard:            'Dashboard',
  'new-scan':           'Run Audit',
  'scan-history':       'Audit History',
  'client-health':      'Client Health',
  'crawl-results':      'Crawl Results',
  'crawl-schedules':    'Crawl Schedules',
  'executive-summary':  'Executive Summary',
  alerts:               'Notifications',
  'assistive-test':     'Assistive Testing',
  'keyboard-test':      'Assistive Testing',
  'assistive-results':  'Assistive Testing',
  'wcag-reference':     'WCAG Reference',
  integrations:         'Channels & Apps',
  'repo-links':         'Connected Repos',
  'fix-history':        'Fix History',
  settings:             'Settings',
};

function crumbs(page, inReport) {
  const home = { label: 'Dashboard', page: 'dashboard' };
  const history = { label: 'Audit History', page: 'scan-history' };
  switch (page) {
    case 'dashboard':         return [];
    case 'scan-history':      return inReport ? [home, { ...history, reset: true }, { label: 'Scan report' }] : [home, { label: 'Audit History' }];
    case 'crawl-results':     return [home, { ...history, tab: 'crawls' }, { label: 'Crawl results' }];
    case 'executive-summary': return [home, { ...history, tab: 'crawls' }, { label: 'Crawl results', page: 'crawl-results' }, { label: 'Executive summary' }];
    case 'assistive-results': return [home, { label: 'Assistive Testing', page: 'assistive-test' }, { label: 'Report' }];
    default:                  return [home, { label: pageTitles[page] ?? 'Dashboard' }];
  }
}

const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

export function ThemeToggle({ className }) {
  const { dark, toggle } = useTheme();
  const Icon = dark ? Sun : Moon;
  return (
    <button type="button" onClick={toggle} aria-pressed={dark} title={dark ? 'Light mode' : 'Dark mode'}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={className ?? 'btn-ghost !px-0 w-8 flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal'}>
      <Icon key={dark ? 'sun' : 'moon'} className={`w-4 h-4 text-ink ${dark ? 'theme-icon-sun' : 'theme-icon-moon'}`} aria-hidden="true" />
    </button>
  );
}

export default function AppHeader() {
  const { activePage, navigate, setSidebarOpen, user, logout, scanHistoryId, setScanHistoryId, setPendingScanHistoryTab } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const menuTriggerRef = useRef(null);

  const initials = user ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() : '?';
  const displayName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ') : '';
  const email = user?.email ?? '';
  const trail = crumbs(activePage, scanHistoryId != null);

  function follow(c) {
    if (c.reset) setScanHistoryId(null);
    if (c.tab) setPendingScanHistoryTab(c.tab);
    navigate(c.page);
  }

  function handleLogout() {
    setMenuOpen(false);
    logout();
    navigate('landing');
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = e => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    const onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); setMenuOpen(false); menuTriggerRef.current?.focus(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 bg-white/85 border-b border-gray-200/80 h-12 flex items-center px-3 sm:px-4 gap-2 flex-shrink-0"
      style={{ WebkitBackdropFilter: 'saturate(1.4) blur(10px)', backdropFilter: 'saturate(1.4) blur(10px)' }}>
      <button className="lg:hidden btn-ghost !px-1.5" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
        <Menu className="w-4 h-4 text-ink" />
      </button>
      <button className="lg:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-teal rounded-lg"
        onClick={() => navigate('dashboard')} aria-label="Go to dashboard">
        <BrandLogo variant="compact" />
      </button>

      {/* Not an <h1>: pages render their own. */}
      <nav aria-label="Breadcrumb" className="min-w-0 flex items-center gap-1.5 text-sm">
        {trail.length === 0 ? (
          <span className="font-semibold text-ink text-base" aria-current="page">Dashboard</span>
        ) : (
          <ol className="m-0 p-0 list-none flex items-center gap-1.5 min-w-0">
            {trail.map((c, i) => {
              const last = i === trail.length - 1;
              const show = last || i === trail.length - 2 ? 'flex' : 'hidden sm:flex';
              return (
                <li key={c.label} className={`items-center gap-1.5 min-w-0 ${show}`}>
                  {last ? (
                    <span className="font-semibold text-ink text-base truncate" aria-current="page">{c.label}</span>
                  ) : (
                    <>
                      <button onClick={() => follow(c)}
                        className="text-body hover:text-teal hover:underline transition-colors whitespace-nowrap rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/50">
                        {c.label}
                      </button>
                      <ChevronRight size={12} className="text-gray-400 flex-shrink-0" aria-hidden="true" />
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </nav>

      <div className="flex items-center gap-3 ml-auto">
        <button onClick={openPalette} aria-label="Open quick navigation"
          className="hidden sm:flex items-center gap-2 h-8 pl-2.5 pr-1.5 rounded-lg border border-solid border-gray-300 bg-white text-body shadow-sm hover:border-teal/50 hover:text-ink transition-[border-color,color] duration-150 w-56">
          <Search size={13} className="text-gray-500" aria-hidden="true" />
          <span className="flex-1 text-left text-xs text-gray-500">Jump to…</span>
          <kbd className="text-[11px] text-gray-500 bg-white border border-solid border-gray-200 rounded px-1 py-px font-sans">{isMac ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        <button className="btn-ghost !px-1.5 relative sm:hidden" onClick={openPalette} aria-label="Open quick navigation">
          <Search className="w-4 h-4 text-ink" />
        </button>
        <ThemeToggle />
        <JobsBell />

        <div className="relative" ref={menuRef}>
          <button ref={menuTriggerRef} onClick={() => setMenuOpen(o => !o)}
            className="flex items-center gap-1.5 pl-0.5 pr-1.5 h-8 rounded-full hover:bg-gray-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal"
            aria-label="User menu" aria-haspopup="true" aria-expanded={menuOpen}>
            <span className="w-6 h-6 rounded-full bg-gradient-to-br from-teal to-iris-600 flex items-center justify-center text-white text-[11px] font-bold select-none flex-shrink-0">{initials}</span>
            <span className="hidden md:block text-xs font-medium text-ink whitespace-nowrap">{displayName}</span>
            <ChevronDown className={`hidden md:block w-3 h-3 text-body flex-shrink-0 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-9 w-52 bg-white rounded-xl border border-gray-200 shadow-pop py-1 z-50 origin-top-right" style={{ animation: 'pop .24s cubic-bezier(.22,1,.36,1) both' }}>
              <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-100">
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-teal to-iris-600 flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-[11px] font-bold">{initials}</span>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink leading-tight truncate m-0">{displayName}</p>
                  <p className="text-[11px] text-body leading-tight truncate m-0">{email}</p>
                </div>
              </div>
              <button onClick={() => { setMenuOpen(false); navigate('settings'); }}
                className="w-full flex items-center gap-2 px-3 h-8 text-xs text-gray-600 hover:bg-gray-100 hover:text-ink transition-colors">
                Settings
              </button>
              <button onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 h-8 text-xs text-gray-600 hover:bg-coral/10 hover:text-coral-700 transition-colors">
                <LogOut size={13} className="flex-shrink-0" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
