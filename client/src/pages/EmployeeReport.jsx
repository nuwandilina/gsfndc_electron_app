import React from 'react';
import { S, key } from '../lib/runtime.js';
import { ROLE_LABELS, DAY_NAMES, INCIDENT_SEVERITIES, trim, parseDate } from '../lib/util.js';
import { icon, statCard, reportCard, datePicker, num, round1, displayDate, leaderLabel, managerLabel, dayKey, shortDay, drParseDate } from '../lib/widgets.jsx';
import { vbars, hbars, donut, pie, lineChart, stackedVbars } from '../lib/charts.jsx';
import { PageHeader } from '../components/ui.jsx';
import { reportMatches, repDefaultRange, repBuckets, repMonthBuckets, reportStatusColor, reportStatusLabel, timeToMinutes, minutesText } from '../lib/data.js';
import { UI } from '../actions.js';

const MID = ' \u00b7 ';

export function reportEmployeeOptions(matches) {
  if (!trim(S.repSearch || '')) return null;
  if (!matches.length) return <div className="rep-suggestions" role="listbox"><div className="rep-suggestion-empty">No matching employees</div></div>;
  return (
    <div className="rep-suggestions" role="listbox">
      {matches.map((m, i) => (
        <button key={m.employeeNumber} type="button" className="rep-suggestion" role="option" onClick={() => UI.reportChoose(i)}>{m.name} <span className="muted">({m.employeeNumber})</span></button>
      ))}
    </div>
  );
}

export function pageEmployeeReport() {
  repDefaultRange();
  return (
    <>
      <PageHeader className="page-head" title="Employee wise report" subtitle="Attendance, leave and incident insights for one employee."
        actions={S.repData ? <button className="btn btn-accent" onClick={() => UI.reportLoad(S.repData.employee.employeeNumber)}>{icon('refresh', 18)}Refresh</button> : null} />
      <div className="m-card report-search"><div className="form-row align-items-end">
        <div className="form-group col-lg-6 col-md-12"><label htmlFor="rep_search">Search employee</label><div className="rep-search-wrap"><input className="form-control" id="rep_search" type="search" autoComplete="off" placeholder="Type a name or employee number" defaultValue={S.repSearch} onInput={() => UI.reportSearch()} onKeyUp={ev => UI.reportSearch(ev)} /><div id="rep_emp_wrap" key={key('rep_emp_wrap')}>{reportEmployeeOptions(reportMatches())}</div></div></div>
        <div className="form-group col-lg-2 col-md-5"><label htmlFor="rep_from_picker">From</label>{datePicker('rep_from', S.repFrom)}</div>
        <div className="form-group col-lg-2 col-md-5"><label htmlFor="rep_to_picker">To</label>{datePicker('rep_to', S.repTo)}</div>
        <div className="form-group col-lg-2 col-md-2"><button className="btn btn-primary btn-block" onClick={() => UI.reportEmployee()}>{icon('chart', 18)}Show</button></div>
      </div></div><div id="reportBody">{employeeReportBody()}</div>
    </>
  );
}

function last7AttendanceChart(byDate, statuses, endKey) {
  const bars = [], labels = [], end = endKey ? drParseDate(endKey) : new Date();
  let present = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i), record = byDate[dayKey(d)], code = record ? record.status : '', isPresent = code === 'P';
    if (isPresent) present++;
    const height = isPresent ? 85 : (code ? 40 : 3), color = code ? reportStatusColor(code, statuses) : '#dcdcdf';
    bars.push(<div key={i} className="vbar" title={code ? reportStatusLabel(code, statuses) + (record.time ? ' at ' + record.time : '') : 'No attendance recorded'}><div className="val">{code || '-'}</div>
      <div className="fill" style={{ height: height + '%', background: color }}></div></div>);
    labels.push(<div key={i}>{DAY_NAMES[d.getDay()]}<br />{shortDay(d)}</div>);
  }
  return (
    <>
      <p className="report-note">Present (P) on <strong>{present}</strong> of the last 7 days.</p><div className="vbars">{bars}</div><div className="vlabels">{labels}</div>
    </>
  );
}

function employeeProfile(e) {
  const field = (label, value) => <div key={label} className="col-md-3 col-6 profile-field"><div className="lbl">{label}</div><div className="v">{value || '-'}</div></div>;
  return (
    <div className="m-card profile-card"><div className="profile-head"><div className="stat-ico">{icon('person', 28)}</div><div><div className="profile-name">{e.name}</div>
      <div className="muted">{e.employeeNumber + MID + (ROLE_LABELS[e.role] || e.role)}</div></div></div><div className="row">
        {field('Shift', e.shift ? e.shift + (e.shiftTime ? ' (' + e.shiftTime + ')' : '') : '')}{field('Core/Agency', e.employmentType)}{field('Finance', e.finance)}{field('Skill/Task', e.skillTask)}
        {field('Reporting line', leaderLabel(e.reportingLine))}{field('Reporting manager', managerLabel(e.reportingManager))}{field('Start date', displayDate(e.startDate))}{field('Telephone', e.telephone)}{field('Email', e.contactEmail)}{field('Status', e.isActive === false ? 'Inactive' : 'Active')}{e.isActive === false ? field('Inactive reason', e.inactiveReason) : null}</div></div>
  );
}

function employeeReportBody() {
  const data = S.repData;
  if (!data) return <div className="m-card"><p className="muted" style={{ margin: 0 }}>Search for an employee above and select them to see the report.</p></div>;
  const e = data.employee, statuses = data.statuses.slice(0);
  let i, j;
  repDefaultRange();
  const startKey = S.repFrom, todayKey = S.repTo, byDate = {}, inPeriod = [], known = {};
  for (i = 0; i < statuses.length; i++) known[statuses[i].code] = true;
  for (i = 0; i < data.attendance.length; i++) {
    const r = data.attendance[i];
    byDate[r.date] = r;
    if (r.date >= startKey && r.date <= todayKey) inPeriod.push(r);
    if (r.status && !known[r.status]) { known[r.status] = true; statuses.push({ code: r.status, description: r.status }); }
  }
  let present = 0;
  for (i = 0; i < inPeriod.length; i++) if (inPeriod[i].status === 'P') present++;
  const rate = inPeriod.length ? Math.round(present / inPeriod.length * 100) : 0;
  const incidentsInPeriod = [];
  for (i = 0; i < data.incidents.length; i++) {
    const when = parseDate(data.incidents[i].occurredAt);
    if (when && dayKey(when) >= startKey && dayKey(when) <= todayKey) incidentsInPeriod.push(data.incidents[i]);
  }
  const periodLabel = displayDate(startKey) + ' - ' + displayDate(todayKey);
  const buckets = repBuckets(startKey, todayKey);

  const mix = [];
  for (i = 0; i < statuses.length; i++) {
    let count = 0;
    for (j = 0; j < inPeriod.length; j++) if (inPeriod[j].status === statuses[i].code) count++;
    if (count) mix.push({ label: reportStatusLabel(statuses[i].code, statuses), value: count, color: reportStatusColor(statuses[i].code, statuses) });
  }
  mix.sort((a, b) => b.value - a.value);

  const weekly = [], monthly = [];
  for (let w = 0; w < buckets.list.length; w++) {
    const bk = buckets.list[w], counts = {}, parts = [];
    let recorded = 0, weekPresent = 0;
    for (i = 0; i < inPeriod.length; i++) {
      const a = inPeriod[i];
      if (a.date < bk.from || a.date > bk.to) continue;
      recorded++;
      if (a.status === 'P') weekPresent++;
      counts[a.status] = (counts[a.status] || 0) + 1;
    }
    weekly.push({ label: bk.label, value: recorded ? Math.round(weekPresent / recorded * 100) : null });
    for (j = 0; j < statuses.length; j++) parts.push({ name: statuses[j].code, value: counts[statuses[j].code] || 0, color: reportStatusColor(statuses[j].code, statuses) });
    monthly.push({ label: bk.label, parts });
  }
  const mixCols = monthly.length > 12 ? monthly.slice(-12) : monthly;
  const unitTitle = buckets.unit === 'week' ? 'Weekly' : 'Monthly';

  const weekdays = [], order = [1, 2, 3, 4, 5, 6, 0];
  for (i = 0; i < order.length; i++) weekdays.push({ label: DAY_NAMES[order[i]], value: 0 });
  let checkIns = [];
  for (i = 0; i < inPeriod.length; i++) {
    if (inPeriod[i].status !== 'P') continue;
    const pd = new Date(+inPeriod[i].date.substr(0, 4), +inPeriod[i].date.substr(5, 2) - 1, +inPeriod[i].date.substr(8, 2));
    weekdays[(pd.getDay() + 6) % 7].value++;
    const minutes = timeToMinutes(inPeriod[i].time);
    if (minutes !== null) checkIns.push({ label: shortDay(pd), value: minutes });
  }
  checkIns = checkIns.slice(-14);
  const timeOpts = { color: '#1e88e5', format: minutesText };
  if (checkIns.length) {
    let lo = checkIns[0].value, hi = checkIns[0].value;
    for (i = 1; i < checkIns.length; i++) { if (checkIns[i].value < lo) lo = checkIns[i].value; if (checkIns[i].value > hi) hi = checkIns[i].value; }
    timeOpts.min = Math.max(0, Math.floor((lo - 30) / 60) * 60);
    timeOpts.max = Math.min(1440, Math.ceil((hi + 30) / 60) * 60);
  }

  const taken = num(e.holidayTaken);
  let left = num(e.holidayLeft);
  if (!left && num(e.holidayEntitled) > taken) left = round1(num(e.holidayEntitled) - taken);
  const balances = [
    { label: 'Holiday entitled', value: num(e.holidayEntitled), color: '#546e7a' }, { label: 'Holiday taken', value: taken, color: '#fb8c00' },
    { label: 'Holidays left', value: left, color: '#7cb342' }, { label: 'Sick', value: num(e.sick), color: '#8e24aa' },
    { label: 'AWOL', value: num(e.awol), color: '#e53935' }, { label: 'Authorised', value: num(e.authorised), color: '#1e88e5' }
  ];

  const allMonths = repMonthBuckets(startKey, todayKey), incidentMonths = [], months = allMonths.length > 12 ? allMonths.slice(-12) : allMonths;
  for (i = 0; i < months.length; i++) {
    let ic = 0;
    for (j = 0; j < data.incidents.length; j++) { const iw = parseDate(data.incidents[j].occurredAt), ik = iw ? dayKey(iw) : ''; if (ik && ik >= months[i].from && ik <= months[i].to) ic++; }
    incidentMonths.push({ label: months[i].label, value: ic });
  }
  const severities = INCIDENT_SEVERITIES.map((sev, idx) => ({ label: sev, value: incidentsInPeriod.filter(n => n.severity === sev).length, color: ['#6e9b5c', '#bd9b39', '#d9822b', '#b3261e'][idx] }));
  const recent = inPeriod.slice(-10).reverse();

  return (
    <>
      {employeeProfile(e)}
      <div className="report-note" style={{ margin: '-4px 0 12px' }}>Report period: <strong>{periodLabel}</strong>{' (' + (Math.round((drParseDate(todayKey) - drParseDate(startKey)) / 86400000) + 1) + ' days)'}</div>
      <div className="row">
        {statCard('Present days', present, 's-done', 'check')}{statCard('Present rate', rate + '%', '', 'chart')}
        {statCard('Other statuses', inPeriod.length - present, 's-pending', 'clock')}{statCard('Incidents reported', incidentsInPeriod.length, 's-high', 'warning')}</div>
      <div className="row">{reportCard(7, 'Last 7 days attendance (P)', last7AttendanceChart(byDate, statuses, todayKey), 'to ' + displayDate(todayKey))}
        {reportCard(5, 'Attendance types', pie(mix), periodLabel)}</div>
      <div className="row">{reportCard(7, unitTitle + ' present rate', lineChart(weekly, { min: 0, max: 100, color: '#43a047', format: v => Math.round(v) + '%' }), periodLabel + ', % of recorded days')}
        {reportCard(5, unitTitle + ' attendance mix', stackedVbars(mixCols), monthly.length > 12 ? 'last 12 ' + buckets.unit + 's of range' : periodLabel)}</div>
      <div className="row">{reportCard(5, 'Present days by weekday', vbars(weekdays, '#2e7d4f'), periodLabel)}
        {reportCard(7, 'Check-in time trend', lineChart(checkIns, timeOpts), 'last 14 present days')}</div>
      <div className="row">{reportCard(7, 'Leave & absence balances', hbars(balances), 'from employee record')}
        {reportCard(5, 'Holiday usage', donut(taken || left ? [{ label: 'Taken', value: taken }, { label: 'Left', value: left }] : []))}</div>
      <div className="row">{reportCard(7, 'Incidents reported by month', vbars(incidentMonths, '#a8553e'), months.length < allMonths.length ? 'last 12 months of range' : periodLabel)}
        {reportCard(5, 'Incident severity', incidentsInPeriod.length ? hbars(severities) : <p className="muted">No incidents reported in this period.</p>, periodLabel)}</div>
      <div className="m-card"><h2>Recent attendance</h2><div className="table-responsive"><table className="table"><thead><tr><th>Date</th><th>Day</th><th>Time</th><th>Status</th></tr></thead><tbody>
        {recent.map((r, k) => {
          const rd = new Date(+r.date.substr(0, 4), +r.date.substr(5, 2) - 1, +r.date.substr(8, 2));
          return <tr key={k}><td>{displayDate(r.date)}</td><td>{DAY_NAMES[rd.getDay()]}</td><td>{r.time}</td><td><span className="badge status-chip" style={{ background: reportStatusColor(r.status, statuses) }}>{reportStatusLabel(r.status, statuses)}</span></td></tr>;
        })}
        {!recent.length ? <tr><td colSpan="4" className="muted">No attendance recorded in this period.</td></tr> : null}
      </tbody></table></div></div>
    </>
  );
}
