import React, { useEffect, useRef } from 'react'
import { AppProvider, useApp } from './context/AppContext'
import AppSidebar from './components/shell/AppSidebar'
import AppHeader, { pageTitles } from './components/shell/AppHeader'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import SignupPage from './pages/SignupPage'
import DashboardPage from './pages/DashboardPage'
import CrawlResultsPage from './pages/CrawlResultsPage'
import CrawlSchedulesPage from './pages/CrawlSchedulesPage'
import AlertsPage from './pages/AlertsPage'
import ExecutiveSummaryPage from './pages/ExecutiveSummaryPage'
import AssistiveTestingPage from './pages/AssistiveTestingPage'
import AssistiveResultsPage from './pages/AssistiveResultsPage'
import SettingsPage from './pages/SettingsPage'
import NewScanPage from './pages/NewScanPage'
import ScanHistoryView from './components/ScanHistory/ScanHistoryView'
import ADAResultsView from './components/ADAResultsView/ADAResultsView'
import VerifyEmailPage from './pages/VerifyEmailPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import WcagReferencePage from './pages/WcagReferencePage'
import IntegrationsPage from './pages/IntegrationsPage'
import RepoLinkingPage from './pages/RepoLinkingPage'
import FixHistoryPage from './pages/FixHistoryPage'
import ClientHealthPage from './pages/ClientHealthPage'
import CommandPalette from './components/shell/CommandPalette'
import { useTheme } from './utils/theme'
import { FEATURES } from './config/appConfig'

const PUBLIC_PAGES = new Set(['landing', 'login', 'signup', 'verify-email', 'forgot-password', 'reset-password']);
const DEFAULT_TITLE = document.title;

function AppInner() {
  const { activePage, navigate, sidebarOpen, setSidebarOpen, scanHistoryId, setScanHistoryId, isAuthenticated } = useApp()
  const { dark, toggle: toggleDark } = useTheme()
  const pageTitle = pageTitles[activePage]
  const firstPage = useRef(true)

  // SPA page changes are silent to screen readers: name the tab after the page and
  // move focus to <main> (labelled with the page name) so the new page is announced
  // and the next Tab starts at its content, not wherever the old focus was.
  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} — AccessZen` : DEFAULT_TITLE
    if (firstPage.current) { firstPage.current = false; return }
    document.getElementById('main-content')?.focus()
  }, [activePage, scanHistoryId, pageTitle])

  // Escape closes the mobile sidebar from anywhere, not just its own backdrop click.
  useEffect(() => {
    if (!sidebarOpen) return
    function handleEscape(e) {
      if (e.key === 'Escape') setSidebarOpen(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [sidebarOpen, setSidebarOpen])

  if (activePage === 'landing') {
    return (
      <LandingPage
        onOpenApp={() => navigate('dashboard')}
        dark={dark}
        toggleDark={toggleDark}
      />
    )
  }

  if (activePage === 'login') {
    return <LoginPage dark={dark} toggleDark={toggleDark} />
  }

  if (activePage === 'signup') {
    return <SignupPage dark={dark} toggleDark={toggleDark} />
  }

  if (activePage === 'verify-email') {
    return <VerifyEmailPage dark={dark} toggleDark={toggleDark} />
  }

  if (activePage === 'forgot-password') {
    return <ForgotPasswordPage dark={dark} toggleDark={toggleDark} />
  }

  if (activePage === 'reset-password') {
    return <ResetPasswordPage dark={dark} toggleDark={toggleDark} />
  }

  if (!isAuthenticated) {
    return <LoginPage dark={dark} toggleDark={toggleDark} />
  }

  return (
    <div className="h-screen">
      <CommandPalette />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-teal focus:text-white focus:font-semibold focus:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        Skip to main content
      </a>
      <div className="flex h-screen overflow-hidden bg-ivory">
        {/* AppSidebar owns its own responsive layout (fixed+slide-in on mobile,
            relative+w-64 on desktop) and its own backdrop — no wrapper needed
            here. A second wrapper with its own width/backdrop previously
            existed and both fought the sidebar's own mobile behavior. */}
        <AppSidebar />

        {/* Main content area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <AppHeader />
          <main id="main-content" tabIndex={-1} aria-label={pageTitle} className="flex-1 overflow-auto focus:outline-none">
            {activePage === 'dashboard' && <DashboardPage />}
            {activePage === 'new-scan' && <NewScanPage />}
            {activePage === 'scan-history' && scanHistoryId == null && (
                <ScanHistoryView onScanClick={(id) => setScanHistoryId(id)} />
              )}
            {activePage === 'scan-history' && scanHistoryId != null && (
                <ADAResultsView
                  scanIdToLoad={scanHistoryId}
                  onClearResult={() => setScanHistoryId(null)}
                />
              )}
            {activePage === 'client-health' && <ClientHealthPage />}
            {activePage === 'crawl-results' && <CrawlResultsPage />}
            {activePage === 'crawl-schedules' && <CrawlSchedulesPage />}
            {activePage === 'alerts' && (FEATURES.notificationsPage ? <AlertsPage /> : <DashboardPage />)}
            {activePage === 'executive-summary' && <ExecutiveSummaryPage />}
            {activePage === 'keyboard-test' && <AssistiveTestingPage />}
            {activePage === 'assistive-test' && <AssistiveTestingPage />}
            {activePage === 'assistive-results' && <AssistiveResultsPage />}
            {activePage === 'wcag-reference' && <WcagReferencePage />}
            {activePage === 'integrations' && <IntegrationsPage />}
            {activePage === 'repo-links' && <RepoLinkingPage />}
            {activePage === 'fix-history' && <FixHistoryPage />}
            {activePage === 'settings' && <SettingsPage />}
          </main>
        </div>
      </div>
    </div>
  )
}

function App() {
  return (
    <AppProvider>
      <AppInner />
    </AppProvider>
  )
}

export default App
