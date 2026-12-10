import React from 'react';
import { S, key } from '../lib/runtime.js';
import { ROLE, MONTH_NAMES, DAY_NAMES, INCIDENT_SEVERITIES, isManagerAccount, incidentIsReviewed, formatDateTime, parseDate, monthKey } from '../lib/util.js';
import { icon, statCard, reportCard, sevBadge, statusBadge, countBy, colorize, num, displayDate, leaderLabel, dayKey, daysAgo, shortDay, datePicker } from '../lib/widgets.jsx';
import { vbars, hbars, donut, pie, teamSizePie, lineChart, groupedColumnChart, employeeMovementTypeBarChart, idealTimeBlocksBarChart, highestIdealTimeBarChart, PALETTE } from '../lib/charts.jsx';
import { PageHeader } from '../components/ui.jsx';
import { currentDashboard, reportStatusColor, reportStatusLabel, exGroups, exStatuses, exUsedStatuses, exAdd } from '../lib/data.js';
import { UI } from '../actions.js';
import MovementProductivityDashboard from './MovementProductivityDashboard.jsx';
import GrProcessingDashboard from './GrProcessingDashboard.jsx';

const MID = ' \u00b7 ';

function dashboardDuration(seconds) {
  const totalSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainder = totalSeconds % 60;
  return hours ? `${hours}h ${minutes}m ${remainder}s` : minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export function pageDashboard() {
  const a = S.account, dash = currentDashboard();
  const copy = {
    NORMAL_USER: 'Report what you see on the warehouse floor and follow up on your own reports.',
    TEAM_LEADER: 'Keep an eye on your team and incident trends in your warehouse.',
    MANAGER: 'Review incidents, manage employees and keep operations running.',
    SUPER_ADMIN: 'Oversee incidents, employees, and warehouse areas.'
  }[a.role];
  return (
    <>
      <PageHeader className="page-head" title={dash === 'productivity' ? 'Productivity dashboard' : 'Welcome, ' + a.name}
        subtitle={dash === 'productivity' ? 'Movement productivity, GR processing and overall productivity.' : copy}
        actions={<>
          {dash === 'incidents' ? <button className="btn btn-accent mr-2" onClick={() => UI.exportExcel()}>{icon('download', 18)}Export Excel</button> : null}
          {dash !== 'productivity' ? <button className="btn btn-accent" onClick={() => UI.refresh()}>{icon('refresh', 18)}Refresh</button> : null}
        </>} />
      {dash === 'incidents' ? incidentDashboard() : dash === 'productivity' ? <ProductivityDashboardTabs /> : employeeDashboard()}
    </>
  );
}

function ProductivityDashboardTabs() {
  const [activeTab, setActiveTab] = React.useState(S.productivityDashboardTab || 'overall');
  const tabs = [
    { id: 'overall', label: 'Overall Productivity', content: <OverallProductivityView /> },
    { id: 'movement', label: 'Movement Productivity', content: <MovementProductivityView /> },
    { id: 'gr', label: 'GR Processing', content: <GrProcessingView /> },
  ];
  const active = tabs.find(tab => tab.id === activeTab) || tabs[0];
  return <>
    <div className="productivity-tabs" role="tablist" aria-label="Productivity dashboards">
      {tabs.map(tab => <button
        key={tab.id}
        id={`productivity-tab-${tab.id}`}
        className={'productivity-tab' + (activeTab === tab.id ? ' active' : '')}
        type="button"
        role="tab"
        aria-selected={activeTab === tab.id}
        aria-controls="productivity-tab-panel"
        onClick={() => {
          S.productivityDashboardTab = tab.id;
          setActiveTab(tab.id);
          if (tab.id === 'movement') UI.loadMovementProductivityDashboard();
        }}
      >{tab.label}</button>)}
    </div>
    <div id="productivity-tab-panel" role="tabpanel" aria-labelledby={`productivity-tab-${active.id}`}>
      {active.content}
    </div>
  </>;
}

function MovementProductivityView() {
  return <MovementProductivityDashboard />;
}

function GrProcessingView() {
  return <GrProcessingDashboard />;
}

function OverallProductivityView() {
  return productivityDashboard();
}

function productivityDashboard() {
  const data = S.productivityDashboardData;
  const displayDashboardDateTime = value => {
    if (!value) return '';
    if (!value.includes('T')) return displayDate(value);
    return displayDate(value.slice(0, 10)) + ' ' + value.slice(11, 16);
  };
  const idealTimeByOperator = data?.idealTimeByOperator || [];
  const idealTimeSearch = String(S.idealTimeSearch || '').trim().toLowerCase();
  const filteredIdealTimeOperators = idealTimeSearch
    ? idealTimeByOperator.filter(operator => [operator.operator, operator.employee_name, operator.employee_number]
      .some(value => String(value || '').toLowerCase().includes(idealTimeSearch)))
    : idealTimeByOperator;
  const idealTimePageSize = 10;
  const idealTimePageCount = Math.max(1, Math.ceil(filteredIdealTimeOperators.length / idealTimePageSize));
  S.productivityIdealPage = Math.min(Math.max(0, S.productivityIdealPage), idealTimePageCount - 1);
  const idealTimePageStart = S.productivityIdealPage * idealTimePageSize;
  const visibleIdealTimeOperators = filteredIdealTimeOperators.slice(idealTimePageStart, idealTimePageStart + idealTimePageSize);
  const idealBlockChartOperators = idealTimeByOperator.slice(0, 10);
  const highestIdealChartOperators = [...idealTimeByOperator]
    .sort((a, b) => b.highestGapSeconds - a.highestGapSeconds || a.operator.localeCompare(b.operator))
    .slice(0, 10);
  const types = data?.typeTotals || [];
  const detailTypes = ['Put Away', 'Replenishment', 'SHU Consolidation', 'Transfer'];
  const typeIndexes = new Map(types.map((item, index) => [item.label.toLowerCase(), index]));
  const typeTotals = new Map(types.map(item => [item.label.toLowerCase(), item.value]));
  const series = types.map((item, index) => ({ name: item.label, color: PALETTE[index % PALETTE.length] }));
  const hourlyGroups = (data?.hourlyCounts || []).map(item => ({ label: String(item.hour).padStart(2, '0') + ':00', values: item.values }));
  const hourlyDetailRows = (data?.hourlyCounts || []).map(item => ({
    hour: item.hour,
    values: detailTypes.map(type => {
      const index = typeIndexes.get(type.toLowerCase());
      return index === undefined ? 0 : item.values[index] || 0;
    })
  }));
  const topEmployeesByType = new Map((data?.topEmployeesByType || []).map(item => [
    item.movement_type.toLowerCase(),
    item.employees.slice(0, 10).map(employee => ({ label: employee.label, value: employee.total }))
  ]));
  const topEmployees = detailTypes.map((type, index) => ({
    name: type,
    color: PALETTE[index % PALETTE.length],
    values: topEmployeesByType.get(type.toLowerCase()) || []
  }));
  return <>
    <div className="m-card"><h2>Date and time range</h2><div className="form-row align-items-end">
      <div className="form-group col-md-4"><label htmlFor="productivity_dashboard_from">From</label><input id="productivity_dashboard_from" className="form-control" type="datetime-local" step="60" value={S.productivityDashboardFrom} disabled={S.productivityDashboardLoading} onChange={event => UI.productivityDashboardRangeChanged('from', event.target.value)} /></div>
      <div className="form-group col-md-4"><label htmlFor="productivity_dashboard_to">To</label><input id="productivity_dashboard_to" className="form-control" type="datetime-local" step="60" value={S.productivityDashboardTo} disabled={S.productivityDashboardLoading} onChange={event => UI.productivityDashboardRangeChanged('to', event.target.value)} /></div>
      <div className="form-group col-md-2"><button className="btn btn-primary" type="button" disabled={S.productivityDashboardLoading} onClick={() => UI.loadProductivityDashboard()}>Load</button></div>
    </div></div>
    {data ? <>
      <div className="row">
        {statCard('Put Away', typeTotals.get('put away') || 0, 's-total', 'chart')}
        {statCard('Replenishment', typeTotals.get('replenishment') || 0, 's-done', 'refresh')}
        {statCard('SHU Consolidation', typeTotals.get('shu consolidation') || 0, 's-purple', 'check')}
        {statCard('Transfer', typeTotals.get('transfer') || 0, 's-teal', 'dashboard')}
      </div>
      <h2 className="dash-sec">{'Movement activity · ' + displayDashboardDateTime(data.from) + (data.to !== data.from ? ' – ' + displayDashboardDateTime(data.to) : '')}</h2>
      <div className="row productivity-chart-row">
        {reportCard(6, 'Hourly movements by type', types.length ? groupedColumnChart(series, hourlyGroups) : <p className="muted">No movements in this date range.</p>)}
        {reportCard(6, 'Total movements by type', types.length ? donut(types) : <p className="muted">No movements in this date range.</p>)}
      </div>
      <div className="row productivity-chart-row">
        {topEmployees.map(type => reportCard(
          6,
          type.name + ' · Top 10 employees',
          type.values.length
            ? employeeMovementTypeBarChart(type.values, type.color, type.name)
            : <p className="muted">No employee movements in this date range.</p>,
          undefined,
          'top-employees-' + type.name
        ))}
      </div>
      <div className="row productivity-chart-row">
        {reportCard(6, 'Total Ideal Blocks', idealBlockChartOperators.length
          ? idealTimeBlocksBarChart(idealBlockChartOperators)
          : <p className="muted">No between-movement intervals in this date range.</p>)}
        {reportCard(6, 'Highest Ideal Time', highestIdealChartOperators.length
          ? highestIdealTimeBarChart(highestIdealChartOperators)
          : <p className="muted">No between-movement intervals in this date range.</p>)}
      </div>
      <div className="m-card">
        <h2>Ideal time between movements · 10 records per page</h2>
        <div className="form-group" style={{ maxWidth: 420 }}>
          <label htmlFor="ideal_time_search">Search by employee name or code</label>
          <input
            id="ideal_time_search"
            className="form-control"
            type="search"
            value={S.idealTimeSearch}
            placeholder="Enter an employee name or code"
            onChange={event => UI.idealTimeSearchChanged(event.target.value)}
          />
        </div>
        <div className="table-responsive">
          <table className="table table-hover dr-matrix ideal-time-table">
            <thead><tr>
              <th>Operator</th>
              <th>Total Ideal Blocks (More than 5 Mins)</th>
              <th>Total Ideal Blocks (More than 10 Mins)</th>
              <th>Highest Ideal Time</th>
            </tr></thead>
            <tbody>
              {visibleIdealTimeOperators.map(operator => (
                <tr key={operator.employee_number}>
                  <td>{operator.operator}</td>
                  <td>{operator.over5Minutes.toLocaleString()}</td>
                  <td>{operator.over10Minutes.toLocaleString()}</td>
                  <td>{dashboardDuration(operator.highestGapSeconds)}</td>
                </tr>
              ))}
              {!filteredIdealTimeOperators.length ? <tr><td colSpan="4" className="muted">{idealTimeSearch ? 'No operators match this search.' : 'No operator intervals found.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
        {idealTimePageCount > 1 ? (
          <div className="d-flex align-items-center justify-content-between mt-2">
            <small className="muted">
              {'Showing ' + (idealTimePageStart + 1) + '–' + Math.min(idealTimePageStart + idealTimePageSize, filteredIdealTimeOperators.length) + ' of ' + filteredIdealTimeOperators.length + ' operators'}
            </small>
            <div>
              <button className="btn btn-sm btn-outline-secondary mr-2" type="button" disabled={S.productivityIdealPage === 0} onClick={() => UI.idealTimePage(-1)}>Previous</button>
              <span>{(S.productivityIdealPage + 1) + ' / ' + idealTimePageCount}</span>
              <button className="btn btn-sm btn-outline-secondary ml-2" type="button" disabled={S.productivityIdealPage >= idealTimePageCount - 1} onClick={() => UI.idealTimePage(1)}>Next</button>
            </div>
          </div>
        ) : null}
      </div>
      <div className="m-card">
        <h2>Hourly movement details</h2>
        <div className="table-responsive">
          <table className="table table-hover dr-matrix">
            <thead><tr><th>Time Range</th>{detailTypes.map(type => <th key={type}>{type}</th>)}</tr></thead>
            <tbody>{hourlyDetailRows.map(({ hour, values }) => (
              <tr key={hour}>
                <td>{String(hour).padStart(2, '0')}:00 - {String((hour + 1) % 24).padStart(2, '0')}:00</td>
                {values.map((value, index) => <td key={detailTypes[index]}>{value}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </> : <div className="m-card"><p className="muted">Loading productivity dashboard…</p></div>}
  </>;
}

function incidentDashboard() {
  const a = S.account, list = S.incidents;
  let pending = 0, high = 0;
  for (const n of list) {
    if (!incidentIsReviewed(n)) pending++;
    if (n.severity === 'High' || n.severity === 'Critical') high++;
  }
  const scope = isManagerAccount(a) ? 'All incidents in the warehouse' : 'Your reported incidents';
  return (
    <>
      <div className="row">
        {statCard('Total incidents', list.length, 's-total', 'dashboard')}{statCard('Pending review', pending, 's-pending', 'clock')}{statCard('Reviewed', list.length - pending, 's-done', 'check')}{statCard('High / critical', high, 's-high', 'warning')}
      </div>
      {a.role !== ROLE.NORMAL_USER ? analytics(list, a) : null}
      <div className="m-card"><h2>Quick actions</h2><button className="btn btn-primary mr-2" onClick={() => UI.go('report')}>{icon('add', 18)}Report incident</button>
        <button className="btn btn-outline-primary" onClick={() => UI.go('log')}>Open incident log</button></div>
      <div className="m-card"><h2>Recent incidents <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{'\u00b7 ' + scope}</span></h2>
        {!list.length ? <p className="muted">No incidents have been reported yet.</p> : (
          <div className="table-responsive"><table className="table table-hover"><thead><tr><th>Title</th><th>Area</th><th>Severity</th><th>Status</th><th>Occurred</th></tr></thead><tbody>
            {list.slice(0, 6).map(n => (
              <tr key={n.id} style={{ cursor: 'pointer' }} onClick={() => UI.openIncident(n.id)}><td>{n.title}</td><td>{n.location}</td><td>{sevBadge(n.severity)}</td><td>{statusBadge(n)}</td><td>{formatDateTime(n.occurredAt)}</td></tr>
            ))}
          </tbody></table></div>
        )}
      </div>
    </>
  );
}

export function attendanceCoverageChart(items) {
  if (!items.length) return <p className="muted">No team leaders or allocated employees found.</p>;
  const columns = items.map(it => ({ label: it.leaderName + ' (' + it.leaderNumber + ')', value: it.presentCount, color: '#1e88e5' }));
  return vbars(columns);
}

function workforceAttendanceSection(list) {
  const data = S.workforceAtt || { counts: [], statuses: [] }, statuses = data.statuses.slice(0), known = {}, byDay = {};
  let i;
  for (i = 0; i < statuses.length; i++) known[statuses[i].code] = true;
  for (i = 0; i < data.counts.length; i++) {
    const c = data.counts[i];
    if (!known[c.status]) { known[c.status] = true; statuses.push({ code: c.status, description: c.status }); }
    (byDay[c.date] = byDay[c.date] || {})[c.status] = c.count;
  }
  const dayTotal = k => { let t = 0; const d = byDay[k] || {}; for (const s in d) if (Object.prototype.hasOwnProperty.call(d, s)) t += d[s]; return t; };
  const today = dayKey(new Date()), todayCounts = byDay[today] || {}, presentToday = todayCounts.P || 0, recordedToday = dayTotal(today);
  const types = countBy(list, e => e.employmentType || 'Not set');
  const typeCard = (n, cls) => types[n] ? statCard(types[n].label + ' employees', types[n].value, cls, 'person', 'type' + n) : statCard('Team leaders', S.leaders.length, cls, 'person', 'type' + n);

  const trend = [], todayMix = [];
  for (i = 29; i >= 0; i--) {
    const td = daysAgo(i), tk = dayKey(td);
    trend.push({ label: shortDay(td), value: byDay[tk] ? byDay[tk].P || 0 : null });
  }
  for (i = 0; i < statuses.length; i++) {
    const code = statuses[i].code;
    if (todayCounts[code]) todayMix.push({ label: reportStatusLabel(code, statuses), value: todayCounts[code], color: reportStatusColor(code, statuses) });
  }
  todayMix.sort((x, y) => y.value - x.value);

  return (
    <>
      <h2 className="dash-sec">{'Today at a glance \u00b7 ' + displayDate(today)}</h2><div className="row stat-row-5">
        {statCard('Employees', list.length, 's-total', 'people')}{statCard('Present today', presentToday, 's-done', 'check')}
        {statCard('Not present today', recordedToday - presentToday, 's-pending', 'clock')}
        {statCard('Inactive employees', list.filter(e => e.isActive === false).length, 's-purple', 'person')}{typeCard(1, 's-teal')}</div>
      {dashboardAttendanceSummary(S.dashAttendance)}
      <h2 className="dash-sec">Attendance</h2><div className="row">
        {reportCard(5, "Today's attendance mix", todayMix.length ? pie(todayMix) : <p className="muted">No attendance recorded today yet.</p>)}
        {reportCard(7, 'Daily present employees', lineChart(trend, { min: 0, color: '#43a047' }), 'last 30 days')}</div>
    </>
  );
}

function employeeDashboard() {
  const list = S.workforce || [], leader = S.account.role === ROLE.TEAM_LEADER;
  const unset = fn => e => fn(e) || 'Not set';
  if (!list.length) {
    return <div className="m-card"><p className="muted">{leader ? 'No employees report to you yet.' : 'No employees have been added yet.'}</p></div>;
  }
  const leaderNumbers = {};
  for (const l of S.leaders) leaderNumbers[l.number] = true;
  const reportsToLeader = list.filter(e => e.reportingLine && leaderNumbers[e.reportingLine]);
  const leaders = colorize(countBy(reportsToLeader, e => leaderLabel(e.reportingLine)).slice(0, 10), 1);
  const coreAgency = colorize(countBy(list, unset(e => e.employmentType)), 3);
  const absent = list.slice(0).sort((x, y) => (num(y.sick) + num(y.awol)) - (num(x.sick) + num(x.awol)));
  const rows = [];
  for (let i = 0; i < absent.length && rows.length < 8; i++) {
    const x = absent[i];
    if (!(num(x.sick) + num(x.awol))) break;
    rows.push(<tr key={x.employeeNumber + ':' + i}><td>{x.name} <span className="muted">({x.employeeNumber})</span></td><td>{x.shift}</td><td>{x.employmentType}</td>
      <td><span className="num-pill pill-orange">{num(x.sick)}</span></td><td><span className="num-pill pill-red">{num(x.awol)}</span></td><td><span className="num-pill pill-blue">{num(x.authorised)}</span></td><td>{x.holidayLeft}</td></tr>);
  }
  return (
    <>
      {workforceAttendanceSection(list)}
      <div className="row">
        {!leader ? <div className="col-lg-6"><div className="m-card"><h2>Team size by reporting line</h2>{teamSizePie(leaders)}</div></div> : null}
        <div className={leader ? 'col-lg-12' : 'col-lg-6'}><div className="m-card"><h2>Core / Agency</h2>{hbars(coreAgency)}</div></div>
      </div>
      <h2 className="dash-sec">Workforce</h2>
      <div className="row">
        <div className="col-lg-4"><div className="m-card"><h2>Employees by shift</h2>{donut(countBy(list, unset(e => e.shift ? e.shift + (e.shiftTime ? ' (' + e.shiftTime + ')' : '') : '')))}</div></div>
        <div className="col-lg-4"><div className="m-card"><h2>Skill / Task</h2>{hbars(colorize(countBy(list, unset(e => e.skillTask)).slice(0, 8), 0))}</div></div>
        <div className="col-lg-4"><div className="m-card"><h2>Finance</h2>{hbars(colorize(countBy(list, unset(e => e.finance)).slice(0, 8), 2))}</div></div>
      </div>
      {!leader ? <section className="m-card attendance-coverage-card" aria-labelledby="attendance-coverage-title">
        <h2 id="attendance-coverage-title">Present employees by team leader</h2>
        <div className="form-row align-items-end attendance-range"><div className="form-group col-md-3 col-sm-5"><label htmlFor="attendanceDate_picker">Date</label>{datePicker('attendanceDate', S.attendanceDate)}</div>
          <div className="form-group col-md-2 col-sm-3"><button className="btn btn-sm btn-primary" onClick={() => UI.showAttendanceCoverage()}>Show</button></div></div>
        <div id="attendanceCoverageChart" key={key('attendanceCoverageChart')}>{attendanceCoverageChart(S.attendanceCoverage)}</div>
      </section> : null}
      <h2 className="dash-sec">Absence</h2><div className="m-card"><h2>Highest absence</h2><div className="table-responsive"><table className="table table-hover"><thead><tr><th>Employee</th><th>Shift</th><th>Core/Agency</th><th>Sick</th><th>AWOL</th><th>Authorised</th><th>Holidays left</th></tr></thead><tbody>
        {rows}
        {!rows.length ? <tr><td colSpan="7" className="muted">No sick or AWOL days recorded.</td></tr> : null}
      </tbody></table></div></div>
    </>
  );
}

function analytics(list, a) {
  const now = new Date(), months = [], days = [];
  let i;
  for (i = 5; i >= 0; i--) {
    const m = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: monthKey(m), label: MONTH_NAMES[m.getMonth()], value: 0 });
  }
  for (i = 6; i >= 0; i--) {
    const dd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.push({ key: dd.getFullYear() + '-' + dd.getMonth() + '-' + dd.getDate(), label: DAY_NAMES[dd.getDay()], value: 0 });
  }
  for (i = 0; i < list.length; i++) {
    const when = parseDate(list[i].occurredAt);
    if (!when) continue;
    const mk = monthKey(when), dk = when.getFullYear() + '-' + when.getMonth() + '-' + when.getDate();
    for (const m of months) if (m.key === mk) m.value++;
    for (const d of days) if (d.key === dk) d.value++;
  }
  const severities = INCIDENT_SEVERITIES.map((sev, idx) => ({ label: sev, value: list.filter(n => n.severity === sev).length, color: ['#6e9b5c', '#bd9b39', '#d9822b', '#b3261e'][idx] }));
  const categories = countBy(list, n => n.type).slice(0, 5);
  const areas = countBy(list, n => n.location).slice(0, 6);
  let leaderCounts = null;
  if (isManagerAccount(a)) {
    const thisMonth = monthKey(now);
    leaderCounts = countBy(list, n => {
      const when2 = parseDate(n.occurredAt);
      return n.assignedTeamLeaderName && when2 && monthKey(when2) === thisMonth ? n.assignedTeamLeaderName : null;
    });
  }
  return (
    <>
      <div className="row"><div className="col-lg-7"><div className="m-card"><h2>Incidents by month</h2>{vbars(months)}</div></div>
        <div className="col-lg-5"><div className="m-card"><h2>Severity</h2>{hbars(severities)}<h2 style={{ marginTop: 18 }}>Top categories</h2>{hbars(categories)}</div></div></div>
      <div className="row"><div className="col-lg-5"><div className="m-card"><h2>Incidents by area</h2>{donut(areas)}</div></div>
        <div className="col-lg-7"><div className="m-card"><h2>Last 7 days</h2>{vbars(days, '#bd9b39')}</div></div></div>
      {leaderCounts ? <div className="m-card"><h2>Team leader incidents this month</h2>{leaderCounts.length ? hbars(leaderCounts, '#4f7f9b') : <p className="muted">No incidents are assigned to team leaders this month.</p>}</div> : null}
    </>
  );
}

export function dashboardAttendanceSummary(data) {
  if (!data) return null;
  const groups = exGroups(data);
  let total = 0, missing = 0;
  for (const g of groups) { total += g.total; missing += g.missing; }
  return (
    <div className="m-card"><h2>Attendance summary <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{'\u00b7 ' + displayDate(data.from) + MID + total + ' records, ' + missing + ' not recorded'}</span></h2>
      <div id="dash_att_table" key={key('dash_att_table')}>{attendanceSummaryTable(data, S.dashAttendanceOpen, 'dashAttendanceToggle')}</div></div>
  );
}

export function attendanceSummaryTable(data, openRows, toggleAction) {
  const statuses = exStatuses(data), used = exUsedStatuses(data, statuses), groups = exGroups(data);
  const cells = g => (
    <>
      {used.map(u => { const n = g.counts[u.code] || 0; return <td key={u.code}>{n ? <strong>{n}</strong> : <span className="muted">0</span>}</td>; })}
      <td><strong>{g.total}</strong></td><td>{g.total ? Math.round(g.present / g.total * 100) + '%' : '-'}</td><td>
        {g.missing ? <span className="num-pill pill-red">{g.missing}</span> : '0'}</td>
    </>
  );
  const row = (cls, level, g, expandable, sub, k) => {
    const open = expandable && openRows[g.key];
    const toggle = expandable ? <span className="ex-caret">{icon(open ? 'expandMore' : 'chevronRight', 18)}</span> : <span className="ex-caret"></span>;
    return (
      <tr key={k} className={cls + (expandable ? ' ex-click' : '')} onClick={expandable ? () => UI[toggleAction](g.key) : undefined}><td className={'ex-name ex-l' + level}>{toggle}{g.name}
        {g.number && g.number !== g.name ? <> <span className="muted">({g.number})</span></> : null}{sub ? <> <span className="badge badge-light ex-count">{sub}</span></> : null}</td>{cells(g)}</tr>
    );
  };
  const body = [];
  const grand = { counts: {}, total: 0, present: 0, missing: 0, headcount: 0 };
  for (const m of groups) {
    exAdd(grand, m);
    body.push(row('ex-manager', 0, m, true, m.leaders.length + ' TL \u00b7 ' + m.headcount + ' emp', m.key));
    if (!openRows[m.key]) continue;
    for (const l of m.leaders) {
      body.push(row('ex-leader', 1, l, true, l.employees.length + ' emp', l.key));
      if (!openRows[l.key]) continue;
      l.employees.forEach((e, k) => body.push(row('ex-employee', 2, { key: '', number: e.employeeNumber, name: e.name, counts: e.counts, total: e.total, present: e.present, missing: e.missing }, false, null, l.key + '#' + k)));
    }
  }
  return (
    <div className="table-responsive"><table className="table dr-matrix ex-matrix"><thead><tr><th>Manager / Team leader / Employee</th>
      {used.map(u => <th key={u.code} title={u.description}><span className="badge status-chip" style={{ background: reportStatusColor(u.code, statuses) }}>{u.code}</span></th>)}
      <th>Total</th><th>Present rate</th><th>Not recorded</th></tr></thead><tbody>
        {body}
        {!groups.length ? <tr><td colSpan={used.length + 4} className="muted">No employees found.</td></tr> : null}
        <tr className="dr-total"><td>Total</td>
          {used.map(u => <td key={u.code}>{grand.counts[u.code] || 0}</td>)}
          <td>{grand.total}</td><td>{(grand.total ? Math.round(grand.present / grand.total * 100) : 0) + '%'}</td><td>{grand.missing}</td></tr>
      </tbody></table></div>
  );
}
