import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, Navigate } from 'react-router-dom';
import { Pill, Stat } from '../components/ui';
import { db } from '../db/db';
import { nairobiToday } from '../domain/dates';
import { countFaults } from '../domain/faults';
import { assessPermit, type AlertLevel } from '../domain/permitAlerts';
import { monthlyProduction, preferredMonth, summariseMonth, volumeInMonth } from '../domain/waterBalance';
import { useRole } from '../hooks/useRole';
import { useTelemetry } from '../telemetry/useTelemetry';
import { useTitle } from '../hooks/useTitle';
import { FAULT_KIND_LABEL, FAULT_STATUS_LABEL, PRIORITY_LABEL } from '../labels';
import { formatDuration, formatM3, formatMonth, formatNumber, formatPercent } from '../lib/format';
import type { FaultPriority, FaultStatus } from '../types';

function MonitoringSummary() {
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const { views } = useTelemetry(assets);
  const active = views.filter((view) => view.state !== 'ok' && !view.acknowledged);
  return (
    <section className="card" data-testid="monitoring-summary">
      <h2>Monitoring</h2>
      <p className="muted">Simulated sample sensors, not a live SCADA feed. {active.length} active alarm{active.length === 1 ? '' : 's'}.</p>
      <Link to="/monitoring">Open monitoring</Link>
    </section>
  );
}

const PRIORITY_RANK: Record<FaultPriority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const LEVEL_ORDER: Record<AlertLevel, number> = { critical: 0, warning: 1, ok: 2 };

export function DashboardPage() {
  const [role] = useRole();
  const faults = useLiveQuery(() => db.faults.toArray(), []);
  const logs = useLiveQuery(() => db.productionLogs.toArray(), []);
  const balances = useLiveQuery(() => db.balances.toArray(), []);
  const permits = useLiveQuery(() => db.permits.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  useTitle('Dashboard');

  const today = nairobiToday();
  const month = useMemo(() => preferredMonth((logs ?? []).map((log) => log.date), today), [logs, today]);
  const metrics = useMemo(() => (faults ? countFaults(faults) : null), [faults]);
  const trend = useMemo(() => (logs ? monthlyProduction(logs) : []), [logs]);
  const maxTrend = Math.max(...trend.map((point) => point.volumeM3), 1);
  const latestMonth = balances?.filter((row) => row.zoneId === null).map((row) => row.month).sort().at(-1) ?? null;
  const summary = balances && latestMonth ? summariseMonth(balances, latestMonth) : null;
  const alerts = useMemo(() => {
    if (!permits || !logs) return [];
    return permits
      .map((permit) => assessPermit(permit, volumeInMonth(logs, month, new Set([permit.sourceId])), month, today))
      .filter((item) => item.overall !== 'ok')
      .sort((a, b) => LEVEL_ORDER[a.overall] - LEVEL_ORDER[b.overall]);
  }, [permits, logs, month, today]);

  if (role !== 'manager') return <Navigate to="/map" replace />;
  if (!faults || !logs || !balances || !permits || !assets || !metrics) return <p className="muted">Loading the dashboard…</p>;

  const active = faults
    .filter((fault) => fault.status !== 'closed')
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.reportedAt.localeCompare(a.reportedAt));
  const monthLogs = logs.filter((log) => log.date.startsWith(`${month}-`) && log.pumpHours != null);
  const meanHours = monthLogs.length ? monthLogs.reduce((sum, log) => sum + (log.pumpHours ?? 0), 0) / monthLogs.length : null;
  const nameOf = (id: string) => assets.find((asset) => asset.id === id)?.name ?? 'Source';

  return (
    <div className="page" data-testid="dashboard">
      <div className="page-head">
        <div>
          <h1>Manager dashboard</h1>
          <p className="muted">Lodwar sample network. Figures below are not a WASREB return.</p>
        </div>
      </div>
      <div className="stat-grid">
        <Stat label="Active faults" value={String(metrics.activeCount)} detail="Not closed" />
        <Stat label="Average time to close" value={formatDuration(metrics.averageCloseHours)} detail="Closed faults on this device" />
        <Stat label={latestMonth ? `${formatMonth(latestMonth)} NRW` : 'NRW'} value={formatPercent(summary?.headline?.nrwPercent ?? null)} detail={summary?.headline ? formatM3(summary.headline.nrwM3) : 'No balance saved'} />
        <Stat label="Permit alerts" value={String(alerts.length)} detail={formatMonth(month)} />
      </div>
      <MonitoringSummary />
      <div className="layout-2">
        <section className="card">
          <h2>Faults by status</h2>
          <ul className="measure">
            {(Object.keys(metrics.byStatus) as FaultStatus[]).map((status) => (
              <li key={status}>
                <span>{FAULT_STATUS_LABEL[status]}</span>
                <strong>{metrics.byStatus[status]}</strong>
              </li>
            ))}
          </ul>
          <h3>Active by priority</h3>
          <ul className="measure">
            {(Object.keys(metrics.openByPriority) as FaultPriority[]).map((priority) => (
              <li key={priority}>
                <span>{PRIORITY_LABEL[priority]}</span>
                <strong>{metrics.openByPriority[priority]}</strong>
              </li>
            ))}
          </ul>
          <ul className="plain-list">
            {active.slice(0, 4).map((fault) => (
              <li key={fault.id}>
                <Link className="list-button" to={`/faults?id=${fault.id}`}>
                  <strong>{FAULT_KIND_LABEL[fault.kind]}</strong>
                  <span>{fault.description}</span>
                  <span className="pill-row">
                    <Pill tone={fault.priority === 'critical' ? 'critical' : 'warning'}>{PRIORITY_LABEL[fault.priority]}</Pill>
                    <Pill>{FAULT_STATUS_LABEL[fault.status]}</Pill>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Production</h2>
          <p className="muted">Mean pump hours in {formatMonth(month)}: {meanHours == null ? '—' : `${formatNumber(meanHours, 1)} h`}</p>
          <div className="trend" role="img" aria-label="Monthly volume abstracted">
            {trend.map((point) => (
              <div className="trend-row" key={point.month}>
                <span>{formatMonth(point.month).replace(/\s+\d{4}$/, '')}</span>
                <span className="trend-track"><span style={{ width: `${(point.volumeM3 / maxTrend) * 100}%` }} /></span>
                <span>{formatM3(point.volumeM3)}</span>
              </div>
            ))}
          </div>
          <p><Link to="/production">Open the production log</Link></p>
        </section>
      </div>
      <section className="card">
        <h2>Permit alerts</h2>
        {alerts.length === 0 ? <p className="empty">No permit warnings for {formatMonth(month)}.</p> : (
          <ul className="plain-list">
            {alerts.map((alert) => (
              <li key={alert.permitId}>
                <Link className="list-button" to="/permits">
                  <strong>{nameOf(alert.sourceId)}</strong>
                  <span>{alert.permitNumber}</span>
                  <span>{alert.messages.join(' ')}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="hint">WASREB reported about 52% non-revenue water, roughly 8 hours of supply a day, and 33% drinking-water quality compliance for this utility in 2024/25. The NRW figure on this page is the sample balance, not a live return. Quality compliance is not tracked in this pilot.</p>
      </section>
    </div>
  );
}
