import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Navigate } from 'react-router-dom';
import { db } from '../db/db';
import { nairobiMonth, nairobiToday } from '../domain/dates';
import { buildMonthlyReport } from '../domain/monthlyReport';
import { preferredMonth } from '../domain/waterBalance';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { ENERGY_LABEL, FAULT_STATUS_LABEL, PRIORITY_LABEL, UTILITY_NAME, UTILITY_SHORT } from '../labels';
import { downloadText } from '../lib/download';
import { formatDate, formatDuration, formatM3, formatMonth, formatNumber, formatPercent } from '../lib/format';
import { toCsv } from '../io/csv';
import type { EnergySource, FaultPriority, FaultStatus } from '../types';

export function ReportPage() {
  const [role] = useRole();
  const logs = useLiveQuery(() => db.productionLogs.toArray(), []);
  const balances = useLiveQuery(() => db.balances.toArray(), []);
  const faults = useLiveQuery(() => db.faults.toArray(), []);
  const permits = useLiveQuery(() => db.permits.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const [month, setMonth] = useState(() => preferredMonth([], nairobiToday()) || nairobiMonth());
  useTitle('Monthly report');

  const report = useMemo(() => {
    if (!logs || !balances || !faults || !permits) return null;
    return buildMonthlyReport({
      month,
      asOf: nairobiToday(),
      logs,
      balances,
      faults,
      permits,
    });
  }, [logs, balances, faults, permits, month]);

  if (role !== 'manager') return <Navigate to="/map" replace />;
  if (!report || !assets || !logs || !balances || !faults || !permits) return <p className="muted">Loading the monthly report…</p>;

  const savedBalances = balances;
  const savedPermits = permits;
  const savedReport = report;
  const nameOf = (id: string) => assets.find((asset) => asset.id === id)?.name ?? id;
  const monthLogs = logs.filter((log) => log.date.startsWith(`${month}-`));
  const monthFaults = faults.filter((fault) => fault.reportedAt.slice(0, 7) === month || (fault.closedAt ?? '').slice(0, 7) === month);

  function exportTables() {
    downloadText(
      `turkana-water-${month}-production.csv`,
      toCsv(
        ['date', 'sourceId', 'sourceName', 'volumeM3', 'meterReadingM3', 'pumpHours', 'waterLevelM', 'energySource', 'notes'],
        monthLogs.map((log) => [log.date, log.sourceId, nameOf(log.sourceId), log.volumeM3, log.meterReadingM3, log.pumpHours, log.waterLevelM, log.energySource, log.notes]),
      ),
      'text/csv',
    );
    downloadText(
      `turkana-water-${month}-balance.csv`,
      toCsv(
        ['month', 'zoneId', 'systemInputM3', 'billedAuthorisedM3', 'notes'],
        savedBalances.filter((row) => row.month === month).map((row) => [row.month, row.zoneId ?? 'system', row.systemInputM3, row.billedAuthorisedM3, row.notes]),
      ),
      'text/csv',
    );
    downloadText(
      `turkana-water-${month}-faults.csv`,
      toCsv(
        ['reportedAt', 'closedAt', 'kind', 'priority', 'status', 'description', 'crew'],
        monthFaults.map((fault) => [fault.reportedAt, fault.closedAt, fault.kind, fault.priority, fault.status, fault.description, fault.crew]),
      ),
      'text/csv',
    );
    downloadText(
      `turkana-water-${month}-permits.csv`,
      toCsv(
        ['permitNumber', 'source', 'permittedDailyM3', 'expiry', 'abstractedM3', 'status', 'messages'],
        savedReport.permits.map((item) => [item.permitNumber, nameOf(item.sourceId), item.volume.allowedToDateM3, savedPermits.find((permit) => permit.id === item.permitId)?.expiryDate ?? '', item.volume.abstractedM3, item.overall, item.messages.join(' ')]),
      ),
      'text/csv',
    );
  }

  const nrw = report.balance.headline;

  return (
    <div className="page report-page" data-testid="report">
      <div className="page-head no-print">
        <div>
          <h1>Monthly report</h1>
          <p className="muted">Print this page, or use the browser’s Print dialog and choose Save as PDF.</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            Print or save PDF
          </button>
          <button type="button" className="btn btn-ghost" onClick={exportTables}>
            Export CSV tables
          </button>
        </div>
      </div>
      <label className="field no-print">
        <span>Month</span>
        <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
      </label>
      <article className="report-sheet">
        <header className="report-banner">
          <p className="stat-label">{UTILITY_SHORT}</p>
          <h2>{UTILITY_NAME}</h2>
          <p>Monthly operations summary · {formatMonth(month)}</p>
          <p className="hint">Figures stored on this device, checked to {formatDate(report.asOf)}. Confirm they are live records before they are used in a WASREB return.</p>
        </header>
        <h3>WASREB indicators this pilot can fill</h3>
        <table>
          <caption className="sr-only">Indicators relevant to a WASREB report</caption>
          <thead>
            <tr>
              <th>Indicator</th>
              <th>This month</th>
              <th>How it is worked out</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Non-revenue water</td>
              <td>{formatPercent(nrw?.nrwPercent ?? null)}</td>
              <td>{nrw ? `${formatM3(nrw.nrwM3)} of ${formatM3(nrw.systemInputM3)} system input. Simplified balance, not a full IWA table.` : 'No balance has been entered for this month.'}</td>
            </tr>
            <tr>
              <td>Hours of supply</td>
              <td>{report.meanPumpHours == null ? '—' : `${formatNumber(report.meanPumpHours, 1)} h`}</td>
              <td>Mean pump hours on the days with a reading. This stands in for hours of supply until a supply-hour log exists.</td>
            </tr>
            <tr>
              <td>Drinking-water quality</td>
              <td>Not recorded</td>
              <td>Laboratory compliance is not in this pilot. WASREB 2024/25 reported about 33% for this utility. Do not copy that figure into this return.</td>
            </tr>
            <tr>
              <td>Metering ratio</td>
              <td>Not recorded</td>
              <td>Customer connections and customer meters are not in this pilot.</td>
            </tr>
          </tbody>
        </table>
        <h3>Production</h3>
        <p>Abstracted {formatM3(report.productionTotalM3)} across {report.bySource.reduce((sum, row) => sum + row.readings, 0)} readings.</p>
        <table>
          <caption className="sr-only">Abstraction by borehole</caption>
          <thead>
            <tr>
              <th>Borehole</th>
              <th className="num">Volume</th>
              <th className="num">Readings</th>
              <th className="num">Mean hours</th>
            </tr>
          </thead>
          <tbody>
            {report.bySource.map((row) => (
              <tr key={row.sourceId}>
                <td>{nameOf(row.sourceId)}</td>
                <td className="num">{formatM3(row.volumeM3)}</td>
                <td className="num">{row.readings}</td>
                <td className="num">{row.meanPumpHours == null ? '—' : formatNumber(row.meanPumpHours, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {report.byEnergy.length > 0 ? (
          <p>Energy: {report.byEnergy.map((row) => `${ENERGY_LABEL[row.energy as EnergySource] ?? row.energy} ${formatM3(row.volumeM3)}`).join(' · ')}</p>
        ) : null}
        <h3>Water balance</h3>
        {nrw ? (
          <p>
            System input {formatM3(nrw.systemInputM3)}. Billed or authorised consumption {formatM3(nrw.billedAuthorisedM3)}. Non-revenue water {formatM3(nrw.nrwM3)} ({formatPercent(nrw.nrwPercent)}).
          </p>
        ) : (
          <p>
            No whole-system or zone balance has been entered for {formatMonth(month)}.
            {savedBalances.some((row) => row.zoneId === null) ? ` The latest saved balance is ${formatMonth([...savedBalances.filter((row) => row.zoneId === null).map((row) => row.month)].sort().at(-1) ?? month)}.` : ''}
          </p>
        )}
        <h3>Faults</h3>
        <p>
          Reported {report.faultsReported}. Closed {report.faultsClosed}. Still open at the end of the period {report.faultsOpenAtMonthEnd}. Average time to close {formatDuration(report.averageCloseHours)}.
        </p>
        <FaultBreakdown faults={monthFaults} />
        <h3>Permits</h3>
        <table>
          <caption className="sr-only">Permit status</caption>
          <thead>
            <tr>
              <th>Permit</th>
              <th>Source</th>
              <th>Status</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {report.permits.map((item) => (
              <tr key={item.permitId}>
                <td>{item.permitNumber}</td>
                <td>{nameOf(item.sourceId)}</td>
                <td>{item.overall === 'ok' ? 'In date' : item.overall === 'warning' ? 'Warning' : 'Action needed'}</td>
                <td>{item.messages.join(' ') || item.volume.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </div>
  );
}

function FaultBreakdown({ faults }: { faults: { status: FaultStatus; priority: FaultPriority }[] }) {
  const byStatus: Record<FaultStatus, number> = { open: 0, assigned: 0, in_progress: 0, closed: 0 };
  const byPriority: Record<FaultPriority, number> = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const fault of faults) {
    byStatus[fault.status] += 1;
    byPriority[fault.priority] += 1;
  }
  return (
    <p className="hint">
      In the month’s fault list: {Object.entries(byStatus).map(([key, count]) => `${FAULT_STATUS_LABEL[key as FaultStatus]} ${count}`).join(', ')}. Priority: {Object.entries(byPriority).map(([key, count]) => `${PRIORITY_LABEL[key as FaultPriority]} ${count}`).join(', ')}.
    </p>
  );
}
