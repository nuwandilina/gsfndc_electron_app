import React from 'react';
import { S, key } from '../lib/runtime.js';
import { FTE_HOURS_PER_WEEK, round2 } from '../lib/util.js';
import { icon, statCard, reportCard, datePicker, Select, VIVID, displayDate, dayKey, drParseDate } from '../lib/widgets.jsx';
import { vbars, hbars, pie, lineChart, stackedVbars, groupedColumnChart } from '../lib/charts.jsx';
import {
  drStatuses, drUsedStatuses, drLeaderGroups, drFilteredRecords, reportStatusColor, reportStatusLabel,
  exGroups, exLeaderBudget, repBuckets, BF_BANDS, BF_TRIGGERS, bfBand, bfEmployees, bfDetailEmployees
} from '../lib/data.js';
import { UI } from '../actions.js';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';

const SUB = { fontWeight: 400, fontSize: 13 };

/* ---------- daily attendance report ---------- */

export function pageDailyReport() {
  const date = S.drDate || dayKey(new Date()), d = drParseDate(date), isToday = date === dayKey(new Date());
  return (
    <>
      <PageHeader className="page-head" title="Daily attendance report" subtitle="Attendance records for one day, by team leader and attendance type."
        actions={<button className="btn btn-accent" onClick={() => UI.drExport()} disabled={!(S.drData && S.drData.records.length)}>{icon('download', 18)}Export Excel</button>} />
      <Card className="report-search"><div className="form-row align-items-end">
        <FormField id="dr_date_picker" label="Attendance date" className="form-group col-md-5">{datePicker('dr_date', date, () => UI.drDate())}</FormField>
        <div className="form-group col-md-5"><div className="btn-group" role="group">
          <button className="btn btn-outline-secondary" onClick={() => UI.drShift(-1)} title="Previous day">{'\u00ab Previous day'}</button>
          <button className="btn btn-outline-secondary" onClick={() => UI.drToday()} disabled={isToday}>Today</button>
          <button className="btn btn-outline-secondary" onClick={() => UI.drShift(1)} title="Next day">{'Next day \u00bb'}</button></div></div>
        <div className="form-group col-md-2 dr-day"><div className="dr-dayname">{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]}</div><div className="muted">{displayDate(date) + (isToday ? ' \u00b7 Today' : '')}</div></div>
      </div></Card><div id="drBody" key={key('drBody')}>{dailyReportBody()}</div>
    </>
  );
}

function statusChip(code, statuses) {
  return <span className="badge status-chip" style={{ background: reportStatusColor(code, statuses) }}>{code}</span>;
}

function dailyReportBody() {
  const data = S.drData;
  if (!data) return <Card><p className="muted" style={{ margin: 0 }}>Choose a date above to load the attendance report.</p></Card>;
  const statuses = drStatuses(data), used = drUsedStatuses(data, statuses), groups = drLeaderGroups(data);
  let present = 0, sickAwol = 0, i, j;
  for (const r of data.records) {
    if (r.status === 'P') present++;
    if (r.status === 'S' || r.status === 'A') sickAwol++;
  }
  const total = data.records.length, rate = total ? Math.round(present / total * 100) : 0;
  const cards = (
    <>
      <div className="row">
        {statCard('Records', total, '', 'check')}{statCard('Present (P)', present, 's-green', 'person')}{statCard('Present rate', rate + '%', 's-teal', 'chart')}
        {statCard('Other statuses', total - present, 's-orange', 'clock')}</div><div className="row">
        {statCard('Not recorded', data.notRecorded.length, 's-high', 'warning')}{statCard('Team leaders', groups.length, 's-purple', 'people')}
        {statCard('Attendance types', used.length, 's-pending', 'chart')}{statCard('Sick / AWOL (S, A)', sickAwol, 's-done', 'warning')}</div>
    </>
  );
  if (!total) {
    return (
      <>
        {cards}
        <Card><p className="muted" style={{ margin: 0 }}>{'No attendance has been recorded for ' + displayDate(data.date) + '. Use the date picker or Previous day to view another day.'}</p></Card>
        {drNotRecordedCard(data)}
      </>
    );
  }
  const columns = [];
  for (i = 0; i < groups.length; i++) {
    if (!groups[i].total) continue;
    const parts = used.map(u => ({ name: reportStatusLabel(u.code, statuses), value: groups[i].counts[u.code] || 0, color: reportStatusColor(u.code, statuses) }));
    columns.push({ label: groups[i].name.split(' ')[0], parts });
  }
  const mix = used.map(u => {
    let c = 0;
    for (const g of groups) c += g.counts[u.code] || 0;
    return { label: reportStatusLabel(u.code, statuses), value: c, color: reportStatusColor(u.code, statuses) };
  });
  mix.sort((a, b) => b.value - a.value);
  const presentBars = [], rateBars = [];
  for (i = 0; i < groups.length; i++) {
    if (!groups[i].total) continue;
    presentBars.push({ label: groups[i].name + ' (' + groups[i].present + ' of ' + groups[i].total + ')', value: groups[i].present, color: VIVID[i % VIVID.length] });
    rateBars.push({ label: groups[i].name.split(' ')[0], value: Math.round(groups[i].present / groups[i].total * 100), color: VIVID[i % VIVID.length] });
  }
  presentBars.sort((a, b) => b.value - a.value);
  const colTotals = [];
  let missingTotal = 0;
  const summaryRows = groups.map((g, gi) => {
    missingTotal += g.missing;
    return (
      <tr key={gi}><td>{g.name}{g.number ? <> <span className="muted">({g.number})</span></> : null}</td>
        {used.map((u, uj) => { const n = g.counts[u.code] || 0; colTotals[uj] = (colTotals[uj] || 0) + n; return <td key={u.code}>{n ? <strong>{n}</strong> : <span className="muted">0</span>}</td>; })}
        <td><strong>{g.total}</strong></td><td>{g.total ? Math.round(g.present / g.total * 100) + '%' : '-'}</td><td>
          {g.missing ? <span className="num-pill pill-red">{g.missing}</span> : '0'}</td></tr>
    );
  });
  const leaderItems = [], statusItems = [];
  for (i = 0; i < groups.length; i++) if (groups[i].total) leaderItems.push({ value: groups[i].number, label: groups[i].name });
  for (j = 0; j < used.length; j++) statusItems.push({ value: used[j].code, label: reportStatusLabel(used[j].code, statuses) });
  return (
    <>
      {cards}
      <div className="row">{reportCard(8, 'Team leader wise attendance types', stackedVbars(columns), displayDate(data.date))}
        {reportCard(4, 'Attendance types', pie(mix), displayDate(data.date))}</div>
      <div className="row">{reportCard(6, 'Present (P) by team leader', hbars(presentBars))}
        {reportCard(6, 'Present rate by team leader (%)', vbars(rateBars))}</div>
      <Card><h2>Team leader summary</h2><ResponsiveTable className="table table-hover dr-matrix"><thead><tr><th>Team leader</th>
        {used.map(u => <th key={u.code} title={u.description}>{statusChip(u.code, statuses)}</th>)}
        <th>Total</th><th>Present rate</th><th>Not recorded</th></tr></thead><tbody>
          {summaryRows}
          <tr className="dr-total"><td>Total</td>
            {used.map((u, uj) => <td key={u.code}>{colTotals[uj] || 0}</td>)}
            <td>{total}</td><td>{rate + '%'}</td><td>{missingTotal}</td></tr></tbody></ResponsiveTable></Card>
      <Card><h2>Attendance records</h2><div className="form-row">
        <div className="form-group col-md-6"><input className="form-control" id="dr_q" type="text" autoComplete="off" placeholder="Search by number, name, finance, skill/task, shift..." defaultValue={S.drQuery} onKeyUp={() => UI.drFilter()} /></div>
        <div className="form-group col-md-3"><Select id="dr_leader" items={leaderItems} selected={S.drLeader} blank="All team leaders" onChange={() => UI.drFilter()} /></div>
        <div className="form-group col-md-3"><Select id="dr_status" items={statusItems} selected={S.drStatus} blank="All attendance types" onChange={() => UI.drFilter()} /></div>
      </div><div id="dr_table" key={key('dr_table')}>{drRecordsTable()}</div></Card>
      {drNotRecordedCard(data)}
    </>
  );
}

function drRecordsTable() {
  const data = S.drData, statuses = drStatuses(data), list = drFilteredRecords();
  return (
    <>
      <ResponsiveTable className="table table-hover"><thead><tr><th>Employee number</th><th>Name</th><th>Team leader</th><th>Shift</th><th>Core/Agency</th><th>Finance</th><th>Skill/Task</th><th>Time</th><th>Attendance</th></tr></thead><tbody>
        {list.map((r, i) => (
          <tr key={i}><td>{r.employeeNumber}</td><td>{r.name}</td><td>{r.leaderName}</td><td>{r.shift}</td><td>{r.employmentType}</td><td>{r.finance}</td><td>{r.skillTask}</td>
            <td>{r.time}</td><td><span className="badge status-chip" style={{ background: reportStatusColor(r.status, statuses) }}>{reportStatusLabel(r.status, statuses)}</span></td></tr>
        ))}
        {!list.length ? <tr><td colSpan="9" className="muted">No records match the filter.</td></tr> : null}
      </tbody></ResponsiveTable><div className="muted" style={{ fontSize: 13 }}>{'Showing ' + list.length + ' of ' + data.records.length + ' records.'}</div>
    </>
  );
}

function drNotRecordedCard(data) {
  if (!data.notRecorded.length) return null;
  return (
    <Card><h2>Not recorded <span className="muted" style={SUB}>{'\u00b7 ' + data.notRecorded.length + ' employees with no attendance on ' + displayDate(data.date)}</span></h2>
      <ResponsiveTable className="table table-hover" wrapperClassName="dr-scroll"><thead><tr><th>Employee number</th><th>Name</th><th>Team leader</th><th>Shift</th></tr></thead><tbody>
        {data.notRecorded.map((m, i) => <tr key={i}><td>{m.employeeNumber}</td><td>{m.name}</td><td>{m.leaderName || '-'}</td><td>{m.shift}</td></tr>)}
      </tbody></ResponsiveTable></Card>
  );
}

/* ---------- extended attendance report ---------- */

export function pageExtendedReport() {
  return (
    <>
      <PageHeader className="page-head" title="Extended attendance report" subtitle="Attendance trends and Bradford Factor by manager, team leader and employee for a date range." />
      <Card className="report-search"><div className="form-row align-items-end">
        <FormField id="ex_from_picker" label="From" className="form-group col-lg-4 col-md-5">{datePicker('ex_from', S.exFrom)}</FormField>
        <FormField id="ex_to_picker" label="To" className="form-group col-lg-4 col-md-5">{datePicker('ex_to', S.exTo)}</FormField>
        <div className="form-group col-lg-2 col-md-2"><button className="btn btn-primary btn-block" onClick={() => UI.exShow()}>{icon('chart', 18)}Show</button></div>
      </div></Card><div id="exBody" key={key('exBody')}>{extendedReportBody()}</div>
    </>
  );
}

function extendedReportBody() {
  const data = S.exData;
  if (!data) return <Card><p className="muted" style={{ margin: 0 }}>Choose a date range above to load the report.</p></Card>;
  const groups = exGroups(data);
  let managers = 0, leaders = 0, total = 0, present = 0;
  for (const g of groups) {
    if (g.number) managers++;
    for (const l of g.leaders) if (l.number) leaders++;
    total += g.total; present += g.present;
  }
  return (
    <>
      <div className="row">{statCard('Managers', managers, 's-purple', 'people')}{statCard('Team leaders', leaders, 's-teal', 'people')}
        {statCard('Employees', data.employees.length, '', 'person')}{statCard('Present rate', (total ? Math.round(present / total * 100) : 0) + '%', 's-green', 'chart')}</div>
      {exLeaderBudgetCard(data)}
      {bradfordSection(data)}
    </>
  );
}

function exLeaderBudgetCard(data) {
  const leaders = exLeaderBudget(data), groups = leaders.map(l => ({ label: l.name.split(' ')[0], values: [l.budget, l.revised, l.actual] }));
  return (
    <Card><h2>Budgeted vs Actual Headcount by team leader</h2>
      {groupedColumnChart([{ name: 'Budget headcount', color: '#1e88e5' }, { name: 'Revised budget headcount', color: '#fb8c00' }, { name: 'Actual headcount (assigned employees)', color: '#43a047' }], groups)}
      <ResponsiveTable className="table table-hover dr-matrix"><thead><tr><th>Team leader</th><th>Budget</th><th>Revised budget</th><th>Actual (assigned)</th><th>Actual vs revised</th></tr></thead><tbody>
        {leaders.length ? leaders.map((l, i) => <tr key={i}><td>{l.name} <span className="muted">({l.number})</span></td><td>{l.budget}</td><td>{l.revised}</td><td>{l.actual}</td><td>{l.actual - l.revised}</td></tr>)
          : <tr><td colSpan="5" className="muted">No team leaders found.</td></tr>}
      </tbody></ResponsiveTable></Card>
  );
}

/* ---------- FTE report ---------- */

function fteBody(data) {
  if (!data) return <p className="muted">Choose a date range and press Show.</p>;
  const t = data.totals;
  const weekGroups = data.weeks.map(w => ({ label: w.start.substr(8, 2) + '/' + w.start.substr(5, 2), values: [w.contracted, w.worked] }));
  const leaderGroups = data.leaders.map(l => ({ label: l.name.split(' ')[0], values: [l.headcount, l.fte] }));
  const utilItems = data.leaders.map(l => ({ label: l.name, value: l.headcount ? Math.round(l.fte / l.headcount * 100) : 0, color: l.fte >= l.headcount * 0.9 ? '#2e7d4f' : l.fte >= l.headcount * 0.75 ? '#bd9b39' : '#a8553e' }));
  const typeItems = data.types.map(x => ({ label: x.type, value: x.fte }));
  const trend = data.weeks.map(w => ({ label: w.start.substr(8, 2) + '/' + w.start.substr(5, 2), value: w.contracted ? Math.round(w.worked / w.contracted * 100) : 0 }));
  const contractedSeries = { name: 'Contracted FTE', color: '#1e88e5' };
  return (
    <>
      <div className="row">{statCard('Contracted FTE (' + t.contractedHours + ' hrs/week)', t.contracted, 's-purple', 'people')}{statCard('Actual FTE (' + t.actualHours + ' hrs/week)', t.fte, 's-green', 'chart')}
        {statCard('FTE gap', t.gap, 's-teal', 'chart')}{statCard('Utilisation', t.utilisation + '%', '', 'check')}</div>
      <Card><h2>Weekly FTE trend <span className="muted" style={SUB}>{'\u00b7 contracted vs actual'}</span></h2>
        {groupedColumnChart([contractedSeries, { name: 'Actual FTE (hours worked / ' + data.hoursPerWeek + ')', color: '#43a047' }], weekGroups)}</Card>
      <Card><h2>Weekly FTE utilisation (%)</h2>{lineChart(trend, { min: 0, max: 100, format: v => Math.round(v) + '%' })}</Card>
      <div className="row"><div className="col-lg-7"><Card><h2>FTE by team leader</h2>{groupedColumnChart([contractedSeries, { name: 'Actual FTE', color: '#43a047' }], leaderGroups)}</Card></div>
        <div className="col-lg-5"><Card><h2>Actual FTE by Core/Agency</h2>{pie(typeItems)}</Card></div></div>
      <Card><h2>FTE utilisation by team leader (%)</h2>{hbars(utilItems)}</Card>
      <Card><h2>FTE by team leader</h2><ResponsiveTable className="table table-hover dr-matrix"><thead><tr><th>Team leader</th><th>Employees</th><th>Contracted FTE</th><th>Contracted hrs/week</th><th>Actual FTE (P)</th><th>Actual hrs/week</th><th>FTE gap</th></tr></thead><tbody>
        {data.leaders.length ? data.leaders.map((l, i) => (
          <tr key={i}><td>{l.name}{l.number ? <> <span className="muted">({l.number})</span></> : null}</td><td>{l.headcount}</td><td>{l.headcount}</td><td>{round2(l.headcount * FTE_HOURS_PER_WEEK)}</td><td>{l.fte}</td><td>{round2(l.fte * FTE_HOURS_PER_WEEK)}</td><td>{round2(l.headcount - l.fte)}</td></tr>
        )) : <tr><td colSpan="7" className="muted">No employees found.</td></tr>}
      </tbody></ResponsiveTable></Card>
    </>
  );
}

export function pageFteReport() {
  return (
    <>
      <PageHeader className="page-head" title="FTE Report" subtitle={'Full-time equivalent: 1 FTE = ' + FTE_HOURS_PER_WEEK + ' hours per week. Contracted FTE is the employees allocated to each team leader (x ' + FTE_HOURS_PER_WEEK + ' hours). Actual FTE is the Present (P) attendance records only (x ' + FTE_HOURS_PER_WEEK + ' hours).'} />
      <Card className="report-search"><div className="form-row align-items-end">
        <FormField id="fte_from_picker" label="From" className="form-group col-lg-4 col-md-5">{datePicker('fte_from', S.fteFrom)}</FormField>
        <FormField id="fte_to_picker" label="To" className="form-group col-lg-4 col-md-5">{datePicker('fte_to', S.fteTo)}</FormField>
        <div className="form-group col-lg-2 col-md-2"><button className="btn btn-primary btn-block" onClick={() => UI.fteShow()}>{icon('chart', 18)}Show</button></div>
      </div></Card><div id="fteBody" key={key('fteBody')}>{fteBody(S.fteData)}</div>
    </>
  );
}

/* ---------- Bradford Factor (extended report) ---------- */

function bfPill(score) {
  const b = BF_BANDS[bfBand(score)];
  return <span className="badge bf-band" style={score ? { background: b.color } : { background: b.color, color: '#3a3a3c' }}>{b.label}</span>;
}

function bfScatter(list) {
  const points = {}, order = [];
  let maxS = 4, maxD = 6, i, k, g;
  for (i = 0; i < list.length; i++) {
    const b = list[i].bradford;
    if (!b.days) continue;
    k = b.spells + ':' + b.days;
    if (!points[k]) { points[k] = { s: b.spells, d: b.days, names: [] }; order.push(points[k]); }
    points[k].names.push(list[i].name);
    if (b.spells > maxS) maxS = b.spells;
    if (b.days > maxD) maxD = b.days;
  }
  if (!order.length) return <p className="muted">No unplanned absence in this range.</p>;
  maxS += 1; maxD = Math.ceil(maxD * 1.1);
  const W = 640, H = 300, L = 46, R = 70, T = 16, B = 42, pw = W - L - R, ph = H - T - B, svg = [];
  const x = s => L + s / maxS * pw, y = d => T + ph - d / maxD * ph;
  for (g = 0; g <= 4; g++) {
    const dv = Math.round(maxD * g / 4), gy = y(dv).toFixed(1);
    svg.push(<line key={'gl' + g} x1={L} y1={gy} x2={W - R} y2={gy} stroke="#e6e6e8" />, <text key={'gt' + g} x={L - 6} y={+gy + 4} textAnchor="end" fontSize="11" fill="#616163">{dv}</text>);
  }
  for (g = 0; g <= maxS; g++) svg.push(<text key={'xs' + g} x={x(g).toFixed(1)} y={H - B + 16} textAnchor="middle" fontSize="11" fill="#616163">{g}</text>);
  svg.push(<text key="xl" x={L + pw / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="#3a3a3c">Spells (S)</text>,
    <text key="yl" x="12" y={T + ph / 2} textAnchor="middle" fontSize="12" fill="#3a3a3c" transform={'rotate(-90 12 ' + (T + ph / 2) + ')'}>Days absent (D)</text>);
  for (i = 0; i < BF_TRIGGERS.length; i++) {
    const t = BF_TRIGGERS[i], color = BF_BANDS[bfBand(t)].color;
    let path = '', started = false, lx = null, ly = null;
    for (let s = 0.5; s <= maxS + 0.0001; s += 0.05) {
      const d = t / (s * s);
      if (d > maxD) continue;
      path += (started ? 'L' : 'M') + x(s).toFixed(1) + ' ' + y(d).toFixed(1) + ' ';
      started = true; lx = x(s); ly = y(d);
    }
    if (path) svg.push(<path key={'tp' + i} d={path} fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="5 4" />, <text key={'tt' + i} x={(lx + 4).toFixed(1)} y={(ly + 4).toFixed(1)} fontSize="11" fontWeight="bold" fill={color}>{'B=' + t}</text>);
  }
  for (i = 0; i < order.length; i++) {
    const p = order[i], score = p.s * p.s * p.d, r = Math.min(16, 5 + Math.sqrt(p.names.length) * 2.5);
    svg.push(<circle key={'c' + i} cx={x(p.s).toFixed(1)} cy={y(p.d).toFixed(1)} r={r.toFixed(1)} fill={BF_BANDS[bfBand(score)].color} fillOpacity=".75" stroke="#fff" strokeWidth="1.5"><title>
      {p.s + ' spell(s), ' + p.d + ' day(s), B = ' + score + ' - ' + p.names.length + ' employee(s): ' + p.names.slice(0, 12).join(', ') + (p.names.length > 12 ? '...' : '')}</title></circle>);
    if (p.names.length > 1) svg.push(<text key={'cn' + i} x={x(p.s).toFixed(1)} y={(y(p.d) + 4).toFixed(1)} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff">{p.names.length}</text>);
  }
  return (
    <svg className="bf-scatter" viewBox={'0 0 ' + W + ' ' + H} width="100%" height={H} preserveAspectRatio="xMidYMid meet"><line x1={L} y1={T + ph} x2={W - R} y2={T + ph} stroke="#d0d0d3" />
      <line x1={L} y1={T} x2={L} y2={T + ph} stroke="#d0d0d3" />{svg}</svg>
  );
}

function bfTimeline(spells, fromKey, toKey) {
  const start = drParseDate(fromKey), span = Math.round((drParseDate(toKey) - start) / 86400000) + 1, W = 220;
  return (
    <svg width={W} height="16" viewBox={'0 0 ' + W + ' 16'}><rect x="0" y="2" width={W} height="12" rx="3" fill="#f2f2f3" />
      {spells.map((sp, i) => {
        const x0 = Math.round((drParseDate(sp.from) - start) / 86400000) / span * W, x1 = (Math.round((drParseDate(sp.to) - start) / 86400000) + 1) / span * W;
        return <rect key={i} x={x0.toFixed(1)} y="2" width={Math.max(3, x1 - x0).toFixed(1)} height="12" rx="2" fill="#b3261e"><title>{displayDate(sp.from) + (sp.to !== sp.from ? ' to ' + displayDate(sp.to) : '') + ' (' + sp.days + ' day' + (sp.days === 1 ? '' : 's') + ')'}</title></rect>;
      })}</svg>
  );
}

function bradfordSection(data) {
  const list = bfEmployees(data), absent = [], bandCounts = BF_BANDS.map(() => 0);
  let spells = 0, days = 0, sick = 0, awol = 0, triggered = 0, i, j;
  for (i = 0; i < list.length; i++) {
    const b = list[i].bradford;
    bandCounts[bfBand(b.score)]++;
    if (!b.days) continue;
    absent.push(list[i]);
    spells += b.spells; days += b.days; sick += b.sick; awol += b.absent;
    if (b.score >= 125) triggered++;
  }
  absent.sort((a, c) => c.bradford.score - a.bradford.score || c.bradford.days - a.bradford.days);
  let avg = 0;
  for (i = 0; i < absent.length; i++) avg += absent[i].bradford.score;
  avg = absent.length ? Math.round(avg / absent.length) : 0;
  const head = (
    <Card className="bf-head"><div className="d-flex justify-content-between align-items-start flex-wrap"><div><h2 style={{ marginBottom: 4 }}>Bradford Factor <span className="muted" style={SUB}>{'\u00b7 ' + displayDate(data.from) + ' to ' + displayDate(data.to)}</span></h2>
      <div className="muted" style={{ fontSize: 13 }}>{'B = S \u00d7 S \u00d7 D, where S = number of separate absence spells and D = total days absent. Counts unplanned absence only: Sick (S) and Absent (A). Rest days inside a spell do not break it. The Bradford Factor is normally measured over a rolling 52 weeks.'}</div></div>
      <button className="btn btn-outline-secondary btn-sm mt-1" onClick={() => UI.exLast52()}>Use last 52 weeks</button></div><div className="bf-legend">
        {BF_BANDS.slice(1).map(band => <span key={band.label}><span className="dot" style={{ background: band.color }}></span>{band.label}</span>)}
      </div></Card>
  );
  const top = (
    <>
      <h2 className="dash-sec">Bradford Factor</h2>{head}<div className="row stat-row-5">{statCard('Employees with absence', absent.length + ' / ' + list.length, 's-purple', 'people')}
        {statCard('Absence spells', spells, 's-orange', 'clock')}{statCard('Days absent (S ' + sick + ', A ' + awol + ')', days, 's-pending', 'warning')}
        {statCard('Average score', avg, 's-teal', 'chart')}{statCard('At warning level (125+)', triggered, 's-high', 'warning')}</div>
    </>
  );
  if (!absent.length) return <>{top}<Card><p className="muted" style={{ margin: 0 }}>No Sick (S) or Absent (A) records in this date range.</p></Card></>;

  const bandPie = [];
  for (i = 0; i < BF_BANDS.length; i++) if (bandCounts[i]) bandPie.push({ label: BF_BANDS[i].label, value: bandCounts[i], color: BF_BANDS[i].color });
  const topScores = [];
  for (i = 0; i < absent.length && i < 15; i++) {
    const tb = absent[i].bradford;
    topScores.push({ label: absent[i].name + ' - ' + tb.spells + ' spell' + (tb.spells === 1 ? '' : 's') + ', ' + tb.days + ' day' + (tb.days === 1 ? '' : 's'), value: tb.score, color: BF_BANDS[bfBand(tb.score)].color });
  }
  const leaders = [], byLeader = {};
  for (i = 0; i < list.length; i++) {
    const e = list[i], k = e.leaderNumber || '-';
    let g = byLeader[k];
    if (!g) { g = byLeader[k] = { name: e.leaderName, number: e.leaderNumber, people: 0, sum: 0, bands: [0, 0, 0, 0, 0, 0] }; leaders.push(g); }
    g.people++; g.sum += e.bradford.score; g.bands[bfBand(e.bradford.score)]++;
  }
  leaders.sort((a, c) => c.sum / c.people - a.sum / a.people);
  const avgBars = [], stacks = [];
  for (i = 0; i < leaders.length; i++) {
    const la = Math.round(leaders[i].sum / leaders[i].people);
    avgBars.push({ label: leaders[i].name + ' (' + leaders[i].people + ' employees)', value: la, color: BF_BANDS[bfBand(la)].color });
    const parts = [];
    for (j = 1; j < BF_BANDS.length; j++) parts.push({ name: BF_BANDS[j].label, value: leaders[i].bands[j], color: BF_BANDS[j].color });
    stacks.push({ label: leaders[i].name.split(' ')[0], parts });
  }
  const buckets = repBuckets(data.from, data.to), trend = buckets.list.map(bk => ({ label: bk.label, values: [0, 0] }));
  for (i = 0; i < absent.length; i++) {
    const sl = absent[i].bradford.list;
    for (let s = 0; s < sl.length; s++) {
      for (j = 0; j < buckets.list.length; j++) if (sl[s].from >= buckets.list[j].from && sl[s].from <= buckets.list[j].to) { trend[j].values[0]++; trend[j].values[1] += sl[s].days; break; }
    }
  }
  return (
    <>
      {top}
      <div className="row">{reportCard(5, 'Employees by Bradford band', pie(bandPie), list.length + ' employees')}{reportCard(7, 'Highest Bradford scores', hbars(topScores), 'top ' + topScores.length)}</div>
      <div className="row">{reportCard(7, 'Frequency vs duration', <>{bfScatter(list)}<div className="muted" style={{ fontSize: 12 }}>Each bubble is a spells/days combination (number = employees). Dashed curves are trigger levels: many short spells score far higher than one long spell.</div></>)}
        {reportCard(5, 'Average Bradford score by team leader', hbars(avgBars))}</div>
      <div className="row">{reportCard(6, 'Employees in each band by team leader', stackedVbars(stacks), 'employees with absence')}
        {reportCard(6, (buckets.unit === 'week' ? 'Weekly' : 'Monthly') + ' absence spells and days', groupedColumnChart([{ name: 'Spells started', color: '#fb8c00' }, { name: 'Days absent', color: '#e53935' }], trend), 'by spell start date')}</div>
      <Card><div className="d-flex justify-content-between align-items-center flex-wrap"><h2>Bradford Factor by employee <span className="muted" style={SUB}>{'\u00b7 ' + absent.length + ' employees with unplanned absence, highest first. Hover a red block on the timeline for spell dates.'}</span></h2>
        <button className="btn btn-outline-secondary btn-sm mb-2" onClick={() => UI.bfExport()} disabled={!absent.length}>{icon('download', 16)}Export Excel</button></div>
        <div className="form-row"><div className="form-group col-md-6"><input className="form-control" id="bf_q" type="text" autoComplete="off" placeholder="Search employee number, name, team leader or manager..." defaultValue={S.bfQuery} onKeyUp={() => UI.bfFilter()} /></div></div>
        <div id="bf_table" key={key('bf_table')}>{bfEmployeeTable(data)}</div></Card>
    </>
  );
}

function bfEmployeeTable(data) {
  const list = bfDetailEmployees(data, S.bfQuery);
  let total = 0;
  for (const e of data.employees) if (e.bradford && e.bradford.days) total++;
  return (
    <>
      <ResponsiveTable className="table table-hover dr-matrix" wrapperClassName="bf-scroll"><thead><tr><th>#</th><th>Employee</th><th>Team leader</th><th>Manager</th><th>Spells (S)</th><th>Days (D)</th><th>Sick</th><th>Absent</th><th>{'S\u00b2 \u00d7 D'}</th><th>Score</th><th>Band</th><th>Spell timeline</th></tr></thead><tbody>
        {list.length ? list.map((a, i) => {
          const ab = a.bradford;
          return (
            <tr key={a.employeeNumber}><td>{i + 1}</td><td>{a.name} <span className="muted">({a.employeeNumber})</span></td><td>{a.leaderName}</td><td>{a.managerName}</td><td>{ab.spells}</td><td>{ab.days}</td>
              <td>{ab.sick}</td><td>{ab.absent}</td><td className="bf-calc">{ab.spells + '\u00b2 \u00d7 ' + ab.days}</td><td><strong>{ab.score}</strong></td><td>{bfPill(ab.score)}</td><td>{bfTimeline(ab.list, data.from, data.to)}</td></tr>
          );
        }) : <tr><td colSpan="12" className="muted">No employees match the search.</td></tr>}
      </tbody></ResponsiveTable><div className="muted" style={{ fontSize: 13 }}>{'Showing ' + list.length + ' of ' + total + ' employees.'}</div>
    </>
  );
}
