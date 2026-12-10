import {
  LayoutDashboard, Settings, X,
  ScanLine, History, CalendarClock, BellRing, ClipboardList, BookOpen, Plug, GitBranch, GitPullRequest,
  Network,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import BrandLogo from '../ui/BrandLogo';
import { FEATURES } from '../../config/appConfig';

export const NAV_SECTIONS = [
  { label: null, items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    label: 'Audits',
    items: [
      { id: 'new-scan',      label: 'Run Audit',     icon: ScanLine },
      { id: 'scan-history',  label: 'Audit History', icon: History  },
      { id: 'client-health', label: 'Client Health', icon: Network  },
    ],
  },
  {
    label: 'Monitoring',
    items: [
      { id: 'crawl-schedules', label: 'Schedules',     icon: CalendarClock },
      ...(FEATURES.notificationsPage ? [{ id: 'alerts', label: 'Notifications', icon: BellRing }] : []),
    ],
  },
  {
    label: 'Integrations',
    items: [
      { id: 'integrations', label: 'Channels & Apps', icon: Plug      },
      { id: 'repo-links',   label: 'Connected Repos', icon: GitBranch },
    ],
  },
  {
    label: 'Tools',
    items: [
      { id: 'fix-history',    label: 'Fix History',       icon: GitPullRequest },
      { id: 'assistive-test', label: 'Assistive Testing', icon: ClipboardList  },
      { id: 'wcag-reference', label: 'WCAG Reference',    icon: BookOpen       },
    ],
  },
  { label: null, items: [{ id: 'settings', label: 'Settings', icon: Settings }] },
];

function isNavActive(navId, activePage) {
  return navId === activePage
    || (navId === 'new-scan' && activePage === 'crawl-results')
    || (navId === 'scan-history' && activePage === 'executive-summary')
    || (navId === 'assistive-test' && (activePage === 'keyboard-test' || activePage === 'assistive-results'));
}

export default function AppSidebar() {
  const { activePage, navigate, sidebarOpen, setSidebarOpen } = useApp();
  const closeRef = useRef(null);

  // On mobile the sidebar opens after the header in Tab order; move focus into it.
  // (Close is lg:hidden, so on desktop this focus() is a no-op.)
  useEffect(() => { if (sidebarOpen) closeRef.current?.focus(); }, [sidebarOpen]);

  return (
    <>
      {sidebarOpen && <div className="fixed inset-0 z-20 bg-ink/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <aside aria-label="Sidebar" className={[
        'fixed inset-y-0 left-0 z-30 w-[216px] bg-white flex flex-col h-full border-r border-gray-200/80',
        'lg:relative lg:translate-x-0 lg:flex lg:visible transition-[transform,visibility] duration-300 ease-out',
        // invisible when closed: off-screen links must also leave the Tab order and the screen reader.
        sidebarOpen ? 'translate-x-0 shadow-pop lg:shadow-none' : '-translate-x-full invisible',
      ].join(' ')}>
        <div className="h-12 px-3 flex items-center justify-between flex-shrink-0 border-b border-gray-100">
          <button onClick={() => navigate('dashboard')} aria-label="Go to dashboard"
            className="hover:opacity-80 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-teal rounded-lg">
            <BrandLogo variant="sidebar" />
          </button>
          <button ref={closeRef} className="lg:hidden p-1 rounded-md text-body hover:bg-gray-100 transition-colors"
            onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
            <X size={15} />
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 px-2 py-2 overflow-y-auto">
          {NAV_SECTIONS.map(section => (
            <div key={section.label || section.items[0].id} className="mb-0.5">
              {section.label && (
                <p className="px-2.5 pt-2.5 pb-1 m-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-iris-600">{section.label}</p>
              )}
              {section.items.map(({ id, label, icon: Icon }) => {
                const active = isNavActive(id, activePage);
                return (
                  <button key={id} onClick={() => { navigate(id); setSidebarOpen(false); }}
                    aria-current={active ? 'page' : undefined}
                    className={[
                      'group w-full flex items-center gap-2 px-2.5 h-8 rounded-lg text-[12px] border-0 transition-[background-color,color] duration-150',
                      active ? 'bg-teal/10 text-teal-800 font-semibold' : 'text-body font-medium hover:bg-gray-100 hover:text-ink',
                    ].join(' ')}>
                    <Icon size={15} strokeWidth={active ? 2.1 : 1.8} className={[
                      'flex-shrink-0 transition-transform duration-200 ease-out group-hover:scale-110',
                      active ? 'text-teal' : 'text-gray-500 group-hover:text-ink',
                    ].join(' ')} />
                    <span className="truncate">{label}</span>
                    {active && <span className="ml-auto w-1 h-1 rounded-full bg-teal" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
