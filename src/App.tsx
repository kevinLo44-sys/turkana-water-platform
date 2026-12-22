import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { ensureSeeded } from './db/seed';
import { useRole } from './hooks/useRole';
import { BalancePage } from './pages/BalancePage';
import { DashboardPage } from './pages/DashboardPage';
import { FaultsPage } from './pages/FaultsPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { MorePage } from './pages/MorePage';
import { PaymentsPage } from './pages/PaymentsPage';
import { SmsPage } from './pages/SmsPage';
import { PermitsPage } from './pages/PermitsPage';
import { ProductionPage } from './pages/ProductionPage';
import { ReportPage } from './pages/ReportPage';
import { readSupabaseConfig } from './sync/config';
import { startSync } from './sync/engine';

const AuthGate = lazy(() => import('./auth/AuthGate').then((module) => ({ default: module.AuthGate })));

const MapPage = lazy(() => import('./pages/MapPage').then((module) => ({ default: module.MapPage })));

function HomeRedirect() {
  const [role] = useRole();
  return <Navigate to={role === 'manager' ? '/dashboard' : '/map'} replace />;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    if (this.state.message) {
      return <p className="boot">Something went wrong ({this.state.message}). Reload the page to try again.</p>;
    }
    return this.props.children;
  }
}

export function App() {
  const config = readSupabaseConfig();
  const pilot = <PilotApp />;
  if (!config) return pilot;
  return (
    <Suspense fallback={<p className="boot">Loading Turkana Water…</p>}>
      <AuthGate config={config}>{pilot}</AuthGate>
    </Suspense>
  );
}

function PilotApp() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    ensureSeeded()
      .then(() => {
        startSync();
        setState('ready');
      })
      .catch(() => setState('error'));
  }, []);

  if (state === 'loading') return <p className="boot">Loading Turkana Water…</p>;
  if (state === 'error') {
    return <p className="boot">This browser blocked on-device storage, so the pilot cannot run here. Allow site data, then reload.</p>;
  }

  return (
    <ErrorBoundary>
      <HashRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/" element={<HomeRedirect />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route
              path="/map"
              element={
                <Suspense fallback={<p className="muted map-loading">Loading the map…</p>}>
                  <MapPage />
                </Suspense>
              }
            />
            <Route path="/faults" element={<FaultsPage />} />
            <Route path="/production" element={<ProductionPage />} />
            <Route path="/balance" element={<BalancePage />} />
            <Route path="/permits" element={<PermitsPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/more" element={<MorePage />} />
            <Route path="/monitoring" element={<MonitoringPage />} />
            <Route path="/sms" element={<SmsPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </ErrorBoundary>
  );
}
