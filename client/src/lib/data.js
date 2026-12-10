/* Data helpers copied verbatim from hta-app/src/ui.js (no markup). */
import { S } from './runtime.js';
import { ROLE, ROLE_LABELS, MONTH_NAMES, pad, trim, incidentIsReviewed, isManagerAccount } from './util.js';
import { leaderLabel, managerLabel, dayKey, daysAgo, shortDay, drParseDate } from './widgets.jsx';

export function typeNames() {
  var names = [];
  for (var i = 0; i < S.empTypes.length; i++) names.push(S.empTypes[i].name);
  return names;
}

export function skillNames() {
  var names = [];
  for (var i = 0; i < S.skills.length; i++) names.push(S.skills[i].name);
  return names;
}

export function managerItems(current) {
  var items = [], known = false;
  for (var i = 0; i < S.managers.length; i++) {
    items.push({ value: S.managers[i].number, label: S.managers[i].name + ' (' + S.managers[i].number + ')' });
    if (S.managers[i].number === current) known = true;
  }
  if (current && !known) items.push({ value: current, label: managerLabel(current) });
  return items;
}

export function financeNames() {
  var names = [];
  for (var i = 0; i < S.finances.length; i++) names.push(S.finances[i].name);
  return names;
}

export function shiftNames() {
  var names = [];
  for (var i = 0; i < S.shifts.length; i++) names.push(S.shifts[i].name);
  return names;
}

export var NAV_GROUP_OF = {
  newPlanningModel: 'functions',
  password: 'account', report: 'incidents', log: 'incidents', incidentCategories: 'incidents',
  attendance: 'employees', employees: 'employees', addEmployee: 'employees', empTypes: 'employees', shifts: 'employees', finances: 'employees', skills: 'employees', attendanceStatuses: 'employees',
  empReport: 'reports', dailyReport: 'reports', extReport: 'reports', fteReport: 'reports', operatorProductivity: 'reports', grActivityOperatorProductivity: 'reports', areas: 'warehouse', locationTypes: 'warehouse', locations: 'warehouse', tlFunctions: 'functions', operatorTargets: 'functions', planningModelMetrics: 'functions', planningModel: 'functions', productivityUpload: 'productivity', grActivityUpload: 'productivity'
};

export function dashboardTypes() {
  var list = [{ id: 'incidents', title: 'Incidents', text: 'Incident trends and reviews', icon: 'warning', cls: 's-high' }];
  if (S.account.role !== ROLE.NORMAL_USER) {
    list.push({ id: 'employees', title: 'Employee operations', text: S.account.role === ROLE.TEAM_LEADER ? 'Your team: shifts, holidays, absence' : 'Workforce, shifts, holidays, absence', icon: 'people', cls: 's-done' });
  }
  if (isManagerAccount(S.account)) list.push({ id: 'productivity', title: 'Productivity', text: 'Movement volume and time between movements', icon: 'chart', cls: 's-teal' });
  return list;
}

export function currentDashboard() {
  var types = dashboardTypes();
  for (var i = 0; i < types.length; i++) if (types[i].id === S.dash) return S.dash;
  for (i = 0; i < types.length; i++) if (types[i].id === 'employees') return 'employees';
  return types[0].id;
}

export function attendanceDefaultDate(referenceDate) {
  var date = referenceDate ? new Date(referenceDate.getTime()) : new Date();
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

export function filteredIncidents() {
  var text = S.filterText.toLowerCase(), result = [];
  for (var i = 0; i < S.incidents.length; i++) {
    var n = S.incidents[i];
    if (S.filterStatus && (incidentIsReviewed(n) ? 'Reviewed' : 'Pending review') !== S.filterStatus) continue;
    if (text && (n.title + ' ' + n.location + ' ' + n.reporterName + ' ' + n.type + ' ' + n.severity + ' ' + n.description).toLowerCase().indexOf(text) < 0) continue;
    result.push(n);
  }
  return result;
}

export function employeeSearchText(e) {
  return [e.employeeNumber, e.username, e.name, e.telephone, e.contactEmail, ROLE_LABELS[e.role] || e.role, e.shift, e.employmentType, e.finance, e.skillTask, leaderLabel(e.reportingLine), managerLabel(e.reportingManager)].join(' ').toLowerCase();
}

export function employeeMatchCount() {
  var n = 0, q = S.empSearch.toLowerCase();
  for (var i = 0; i < S.employees.length; i++) if (employeeSearchText(S.employees[i]).indexOf(q) >= 0) n++;
  return n;
}

export function attendanceSlotTime(now) {
  now = now || new Date();
  return pad(now.getHours()) + ':' + pad(Math.floor(now.getMinutes() / 15) * 15);
}

export var STATUS_COLORS = { P: '#2e7d4f', RD: '#4f7f9b', AA: '#bd9b39', H: '#7b6aa8', OT: '#6e9b5c', S: '#d9822b', A: '#b3261e', MAT: '#c2185b', PAT: '#0097a7', HD: '#8d6e63' };
export var EXTRA_STATUS_COLORS = ['#5c6bc0', '#f4511e', '#00897b', '#ad1457', '#7cb342', '#6d4c41', '#3949ab', '#fb8c00', '#546e7a', '#999999'];
export function timeToMinutes(text) { var m = /^(\d{1,2}):(\d{2})/.exec(text || ''); return m ? +m[1] * 60 + +m[2] : null; }
export function minutesText(v) { v = Math.round(v); return pad(Math.floor(v / 60)) + ':' + pad(v % 60); }
export function reportStatusColor(code, statuses) {
  if (STATUS_COLORS[code]) return STATUS_COLORS[code];
  var extra = 0;
  for (var i = 0; i < statuses.length; i++) {
    if (statuses[i].code === code) break;
    if (!STATUS_COLORS[statuses[i].code]) extra++;
  }
  return EXTRA_STATUS_COLORS[extra % EXTRA_STATUS_COLORS.length];
}

export function reportStatusLabel(code, statuses) {
  for (var i = 0; i < statuses.length; i++) if (statuses[i].code === code) return code + ' - ' + statuses[i].description;
  return code;
}

let reportSearchSource, reportSearchIndex = [], reportSearchQuery, reportSearchResult = [];
export function reportMatches() {
  const q = trim(S.repSearch).toLowerCase();
  if (reportSearchSource !== S.repEmployees) {
    reportSearchSource = S.repEmployees;
    reportSearchIndex = S.repEmployees.map(employee => ({ employee, text: (employee.employeeNumber + ' ' + employee.name).toLowerCase() }));
    reportSearchQuery = undefined;
  }
  if (q !== reportSearchQuery) {
    reportSearchQuery = q;
    reportSearchResult = q ? reportSearchIndex.filter(entry => entry.text.includes(q)).map(entry => entry.employee) : [];
  }
  return reportSearchResult;
}

export function repDefaultRange() {
  if (!S.repTo) S.repTo = dayKey(new Date());
  if (!S.repFrom) S.repFrom = dayKey(daysAgo(29));
}

export function repBuckets(fromKey, toKey) {
  var from = drParseDate(fromKey), to = drParseDate(toKey), days = Math.round((to - from) / 86400000) + 1, list = [], d;
  if (days <= 124) {
    for (d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
      var end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6);
      if (end > to) end = to;
      list.push({ label: shortDay(d), from: dayKey(d), to: dayKey(end) });
    }
    return { unit: 'week', list: list };
  }
  return { unit: 'month', list: repMonthBuckets(fromKey, toKey) };
}

export function repMonthBuckets(fromKey, toKey) {
  var from = drParseDate(fromKey), to = drParseDate(toKey), list = [];
  for (var d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    list.push({ label: MONTH_NAMES[d.getMonth()] + ' ' + String(d.getFullYear()).substr(2), from: dayKey(d < from ? from : d), to: dayKey(last > to ? to : last) });
  }
  return list;
}

export function drStatuses(data) {
  var list = data.statuses.slice(0), known = {}, i;
  for (i = 0; i < list.length; i++) known[list[i].code] = true;
  for (i = 0; i < data.records.length; i++) {
    var c = data.records[i].status;
    if (c && !known[c]) { known[c] = true; list.push({ code: c, description: c }); }
  }
  return list;
}

export function drLeaderGroups(data) {
  var groups = [], byKey = {}, i;
  var group = function (number, name) {
    var key = number || '-';
    if (!byKey[key]) { byKey[key] = { number: number, name: name || number || 'Unassigned', counts: {}, total: 0, present: 0, missing: 0 }; groups.push(byKey[key]); }
    return byKey[key];
  };
  for (i = 0; i < data.leaders.length; i++) group(data.leaders[i].number, data.leaders[i].name);
  for (i = 0; i < data.records.length; i++) {
    var r = data.records[i], g = group(r.leaderNumber, r.leaderName);
    g.counts[r.status] = (g.counts[r.status] || 0) + 1;
    g.total++;
    if (r.status === 'P') g.present++;
  }
  for (i = 0; i < data.notRecorded.length; i++) group(data.notRecorded[i].leaderNumber, data.notRecorded[i].leaderName).missing++;
  var shown = [];
  for (i = 0; i < groups.length; i++) if (groups[i].total || groups[i].missing) shown.push(groups[i]);
  shown.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  return shown;
}

export function drUsedStatuses(data, statuses) {
  var used = [], i, j;
  for (i = 0; i < statuses.length; i++) {
    for (j = 0; j < data.records.length; j++) if (data.records[j].status === statuses[i].code) { used.push(statuses[i]); break; }
  }
  used.sort(function (a, b) { return a.code === 'P' ? -1 : b.code === 'P' ? 1 : 0; });
  return used;
}

export function drFilteredRecords() {
  var data = S.drData, q = trim(S.drQuery || '').toLowerCase(), list = [];
  for (var i = 0; i < data.records.length; i++) {
    var r = data.records[i];
    if (S.drLeader && r.leaderNumber !== S.drLeader) continue;
    if (S.drStatus && r.status !== S.drStatus) continue;
    if (q && (r.employeeNumber + ' ' + r.name + ' ' + r.finance + ' ' + r.skillTask + ' ' + r.shift + ' ' + r.employmentType + ' ' + r.leaderName).toLowerCase().indexOf(q) < 0) continue;
    list.push(r);
  }
  return list;
}

export function exStatuses(data) {
  var list = data.statuses.slice(0), known = {}, i, c;
  for (i = 0; i < list.length; i++) known[list[i].code] = true;
  for (i = 0; i < data.employees.length; i++) {
    for (c in data.employees[i].counts) if (!known[c]) { known[c] = true; list.push({ code: c, description: c }); }
  }
  return list;
}

export function exAdd(target, e) {
  for (var c in e.counts) target.counts[c] = (target.counts[c] || 0) + e.counts[c];
  target.total += e.total; target.present += e.present; target.missing += e.missing; target.headcount += e.headcount || 1;
}

export function exGroups(data) {
  var managers = [], byManager = {}, i;
  var blank = function (key, number, name) { return { key: key, number: number, name: name, counts: {}, total: 0, present: 0, missing: 0, headcount: 0 }; };
  for (i = 0; i < data.employees.length; i++) {
    var e = data.employees[i], mKey = 'm:' + e.managerNumber, lKey = mKey + '|l:' + e.leaderNumber;
    var m = byManager[mKey];
    if (!m) { m = byManager[mKey] = blank(mKey, e.managerNumber, e.managerName); m.leaders = []; m.byLeader = {}; managers.push(m); }
    var l = m.byLeader[lKey];
    if (!l) { l = m.byLeader[lKey] = blank(lKey, e.leaderNumber, e.leaderName); l.employees = []; m.leaders.push(l); }
    l.employees.push(e);
    exAdd(l, e); exAdd(m, e);
  }
  var byName = function (a, b) {
    if (!a.number !== !b.number) return a.number ? -1 : 1;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  };
  managers.sort(byName);
  for (i = 0; i < managers.length; i++) {
    managers[i].leaders.sort(byName);
    for (var j = 0; j < managers[i].leaders.length; j++) managers[i].leaders[j].employees.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  }
  return managers;
}

export function exUsedStatuses(data, statuses) {
  var used = [], i, j;
  for (i = 0; i < statuses.length; i++) {
    for (j = 0; j < data.employees.length; j++) if (data.employees[j].counts[statuses[i].code]) { used.push(statuses[i]); break; }
  }
  used.sort(function (a, b) { return a.code === 'P' ? -1 : b.code === 'P' ? 1 : 0; });
  return used;
}

export function exLeaderBudget(data) {
  var list = [], byKey = {}, i, g;
  var group = function (number, name) {
    g = byKey[number];
    if (!g) { g = byKey[number] = { number: number, name: name, budget: 0, revised: 0, actual: 0 }; list.push(g); }
    return g;
  };
  for (i = 0; i < data.employees.length; i++) {
    var e = data.employees[i];
    if (e.inBudget && e.leaderNumber) group(e.leaderNumber, e.leaderName).actual++;
  }
  var budgets = data.leaderBudgets || [];
  for (i = 0; i < budgets.length; i++) {
    g = group(budgets[i].number, budgets[i].name);
    g.budget = budgets[i].budget; g.revised = budgets[i].revised;
  }
  list.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  return list;
}

export var BF_BANDS = [
  { label: 'No absence (0)', min: 0, max: 0, color: '#d0d0d3' },
  { label: 'Low (1-49)', min: 1, max: 49, color: '#2e7d4f' },
  { label: 'Monitor (50-124)', min: 50, max: 124, color: '#bd9b39' },
  { label: 'Stage 1 warning (125-399)', min: 125, max: 399, color: '#d9822b' },
  { label: 'Stage 2 warning (400-649)', min: 400, max: 649, color: '#c0562a' },
  { label: 'Final review (650+)', min: 650, max: Infinity, color: '#b3261e' }
];

export var BF_TRIGGERS = [50, 125, 400, 650];
export function bfBand(score) {
  for (var i = BF_BANDS.length - 1; i >= 0; i--) if (score >= BF_BANDS[i].min) return i;
  return 0;
}

export function bfEmployees(data) {
  var list = [];
  for (var i = 0; i < data.employees.length; i++) if (data.employees[i].bradford) list.push(data.employees[i]);
  return list;
}

export function bfDetailEmployees(data, query) {
  var list = [], q = trim(query || '').toLowerCase();
  for (var i = 0; i < data.employees.length; i++) {
    var e = data.employees[i], b = e.bradford;
    if (!b || !b.days) continue;
    if (q && (e.employeeNumber + ' ' + e.name + ' ' + e.leaderName + ' ' + e.managerName).toLowerCase().indexOf(q) < 0) continue;
    list.push(e);
  }
  list.sort(function (a, c) { return c.bradford.score - a.bradford.score || c.bradford.days - a.bradford.days; });
  return list;
}

