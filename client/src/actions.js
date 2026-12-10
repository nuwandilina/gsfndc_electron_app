/* UI actions (the HTA "UI" object). Service calls go to the Node API; the server takes the account from the session token. */
import { createAutocomplete } from './lib/autocomplete.js';
import { defaultProductivityDashboardRange, productivityDashboardRangeError } from './lib/productivityDashboardRange.js';
import { S, $, val, rpc, act, flash, render, renderPage, setHtml, update, clearFlash, saveToken, clearToken, handleError } from './lib/runtime.js';
import { ROLE, MAX_IMAGES, MAX_IMAGE_SIZE, EMPLOYEE_EXTRA_FIELDS, pad, trim, localDateTimeValue, appError, isManagerAccount } from './lib/util.js';
import { readDate, readTime, writeTime, readDt, dayKey, daysAgo, drParseDate } from './lib/widgets.jsx';
import { NAV_GROUP_OF, currentDashboard, attendanceDefaultDate, employeeSearchText, attendanceSlotTime, reportMatches, bfDetailEmployees } from './lib/data.js';
import { exportIncidentsToExcel, exportAttendanceToExcel, exportBradfordToExcel, exportOperatorProductivityToExcel, saveEmployeeTemplate, readEmployeeSheet, saveLocationTemplate, readLocationSheet, readProductivityBatches, readGrActivityBatches } from './lib/xlsx.js';

/* ---------- loading (reload / dashboard) ---------- */

let movementProductivityRequestId = 0;
let grProcessingRequestId = 0;
let productivityDashboardRequestId = 0;
let productivitySuggestRequestId = 0;
const operatorAutocomplete = createAutocomplete({
  fetchSuggestions: query => rpc('svcSuggestOperatorProductivityEmployees', query),
  onChange: (matches, status) => { S.operatorProductivitySuggestions = matches; S.operatorSuggestionStatus = status; update(); }
});
const grOperatorAutocomplete = createAutocomplete({
  fetchSuggestions: query => rpc('svcSuggestGrActivityEmployees', query),
  onChange: (matches, status) => { S.grOperatorProductivitySuggestions = matches; S.grOperatorSuggestionStatus = status; update(); }
});

async function runResumableImport({ file, reader, rpcName, sessionKey, progressKey, resultKey, phase }) {
  let session = S[sessionKey];
  if (!session || session.file !== file) {
    session = {
      file,
      iterator: reader(file, 1000)[Symbol.asyncIterator](),
      uploadId: crypto.randomUUID(),
      batchIndex: 0,
      pendingBatch: null,
      processed: 0,
      total: 0,
      totals: { created: 0, duplicates: 0, employeesCreated: 0, errorCount: 0 },
      errors: []
    };
    S[sessionKey] = session;
  }
  S[progressKey] = { phase: session.pendingBatch || session.processed ? 'Uploading' : 'Reading file', processed: session.processed, total: session.total, percent: session.total ? Math.floor(session.processed * 100 / session.total) : 0 };
  update();
  while (true) {
    if (!session.pendingBatch) {
      let next;
      try { next = await session.iterator.next(); }
      catch (error) {
        S[sessionKey] = null;
        throw error;
      }
      if (next.done) break;
      session.pendingBatch = next.value;
      session.total = next.value.total;
    }
    S[progressKey] = { phase: phase && session.batchIndex === 0 ? 'Checking existing records' : 'Uploading', processed: session.processed, total: session.total, percent: session.total ? Math.floor(session.processed * 100 / session.total) : 0 };
    update();
    const result = await rpc(rpcName, session.pendingBatch.items, `${session.uploadId}:${session.batchIndex}`);
    session.totals.created += result.created;
    session.totals.duplicates += result.duplicates;
    session.totals.employeesCreated += result.employeesCreated || 0;
    session.totals.errorCount += result.errorCount;
    for (const error of result.errors || []) if (session.errors.length < 100) session.errors.push(error);
    session.processed += session.pendingBatch.items.length;
    session.batchIndex++;
    session.pendingBatch = null;
    S[progressKey] = { phase: 'Uploading', processed: session.processed, total: session.total, percent: Math.floor(session.processed * 100 / session.total) };
    update();
  }
  S[resultKey] = { ...session.totals, errors: session.errors, errorsTruncated: session.totals.errorCount > session.errors.length };
  S[sessionKey] = null;
  if (rpcName === 'svcImportProductivity') {
    S.productivityDashboardData = null;
    S.movementProductivityData = null;
  } else if (rpcName === 'svcImportGrActivity') {
    S.grProcessingData = null;
  }
  S[progressKey] = null;
  update();
  flash(session.totals.errorCount ? 'warning' : 'success',
    session.totals.created + ' new row(s) saved; ' + session.totals.duplicates + ' duplicate(s) skipped; ' +
    session.totals.errorCount + ' row(s) failed.' + (session.totals.employeesCreated ? ' ' + session.totals.employeesCreated + ' employee record(s) added.' : ''));
}

async function requireAccount() {
  return rpc('requireAccount');
}

export async function reload() {
  const dashboardPromise = S.page === 'dashboard' ? loadDashboard() : Promise.resolve();
  const referenceDataPromise = Promise.all([
    rpc('svcListAreas'), rpc('svcListLocationTypes'), rpc('svcListEmploymentTypes'), rpc('svcListShifts'), rpc('svcListFinance'), rpc('svcListPlanningModelMetrics'), rpc('svcListSkills'),
    rpc('svcTeamLeaders'), rpc('svcManagers'), rpc('svcListIncidentCategories'),
    S.account.role !== ROLE.NORMAL_USER ? rpc('svcListAttendanceStatuses') : Promise.resolve(null),
    rpc('svcListIncidents')
  ]);
  const [areas, locationTypes, empTypes, shifts, finances, planningMetrics, skills, leaders, managers, incidentCategories, attendanceStatuses, incidents] = await referenceDataPromise;
  S.areas = areas; S.locationTypes = locationTypes; S.empTypes = empTypes; S.shifts = shifts; S.finances = finances; S.planningMetrics = planningMetrics; S.skills = skills; S.leaders = leaders; S.managers = managers;
  if (attendanceStatuses) S.attendanceStatuses = attendanceStatuses;
  S.incidentCategories = incidentCategories;
  S.incidents = incidents;
  if (S.page === 'attendance') {
    const attendanceStamp = S.attendanceAt || localDateTimeValue(new Date());
    if (S.account.role === ROLE.TEAM_LEADER || S.attendanceLeaderNumber) {
      S.attendance = await rpc('svcListAttendance', attendanceStamp.substr(0, 10), attendanceStamp.substr(11, 5), false, S.attendanceLeaderNumber);
    } else S.attendance = [];
  }
  await dashboardPromise;
}

async function loadAttendanceCoverage(resetDate) {
  if (resetDate || !S.attendanceDate) S.attendanceDate = attendanceDefaultDate();
  S.attendanceCoverage = await rpc('svcAttendanceCoverage', S.attendanceDate, S.attendanceDate);
}

async function loadDashboard(force = false) {
  if (currentDashboard() === 'employees') {
    const today = attendanceDefaultDate();
    S.attendanceDate = today;
    const [workforce, workforceAtt, dashAttendance, attendanceCoverage] = await Promise.all([
      rpc('svcEmployeeOverview'), rpc('svcWorkforceAttendance', 30), rpc('svcExtendedAttendance', today, today),
      rpc('svcAttendanceCoverage', today, today)
    ]);
    S.workforce = workforce; S.workforceAtt = workforceAtt;
    if (!S.dashAttendance || S.dashAttendance.from !== today) S.dashAttendanceOpen = {};
    S.dashAttendance = dashAttendance;
    S.attendanceCoverage = attendanceCoverage;
  } else if (currentDashboard() === 'productivity') {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    const previousDate = date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    const dashboardRange = defaultProductivityDashboardRange();
    const dateChanged = S.productivityDashboardFrom !== dashboardRange.from || S.productivityDashboardTo !== dashboardRange.to;
    const needsDashboardData = force || dateChanged || !S.productivityDashboardData;
    S.productivityDashboardFrom = dashboardRange.from;
    S.productivityDashboardTo = dashboardRange.to;
    if (dateChanged || !S.movementProductivityDate) {
      S.movementProductivityDate = previousDate;
      S.movementProductivityFilters = { teamLeader: '', shiftType: '', activityStatuses: [], startHour: 0, endHour: 23 };
      S.movementProductivityData = null;
      S.grProcessingDate = previousDate;
      S.grProcessingData = null;
      movementProductivityRequestId++;
      grProcessingRequestId++;
    }
    if (!needsDashboardData) return;
    if (S.productivityDashboardLoading) return;
    const requestId = ++productivityDashboardRequestId;
    S.productivityDashboardLoading = true;
    try {
      const data = await rpc('svcProductivityDashboard', dashboardRange.from, dashboardRange.to);
      if (requestId === productivityDashboardRequestId) S.productivityDashboardData = data;
    } finally {
      if (requestId === productivityDashboardRequestId) S.productivityDashboardLoading = false;
    }
    S.productivityIdealPage = 0;
  }
}

function loadMovementProductivityReport(date = S.movementProductivityDate, freezePage = false) {
  date = date || readDate('movement_productivity_date');
  if (!date) {
    flash('danger', 'Choose a valid shift date.');
    return;
  }
  S.movementProductivityDate = date;
  const filters = { ...S.movementProductivityFilters, activityStatuses: [...S.movementProductivityFilters.activityStatuses] };
  const requestId = ++movementProductivityRequestId;
  S.movementProductivityLoading = true;
  update();
  const load = async () => {
    try {
      const data = await rpc('svcMovementProductivityReport', date, filters);
      if (requestId === movementProductivityRequestId) S.movementProductivityData = data;
    } catch (error) {
      handleError(error);
    } finally {
      if (requestId === movementProductivityRequestId) {
        S.movementProductivityLoading = false;
        update();
      }
    }
  };
  return freezePage ? act(load, 'Loading movement productivity...') : load();
}

function loadOverallProductivityData(from, to = from) {
  if (S.productivityDashboardData || S.productivityDashboardLoading) return;
  S.productivityDashboardFrom = from;
  S.productivityDashboardTo = to;
  const requestId = ++productivityDashboardRequestId;
  S.productivityDashboardLoading = true;
  update();
  return rpc('svcProductivityDashboard', from, to)
    .then(data => {
      if (requestId === productivityDashboardRequestId) S.productivityDashboardData = data;
    })
    .catch(handleError)
    .finally(() => {
      if (requestId === productivityDashboardRequestId) {
        S.productivityDashboardLoading = false;
        update();
      }
    });
}

async function preloadProductivityTabs() {
  if (!S.account || !isManagerAccount(S.account) || S.page !== 'dashboard' || currentDashboard() !== 'employees') return;

  const previousDate = new Date();
  previousDate.setDate(previousDate.getDate() - 1);
  const date = previousDate.getFullYear() + '-' + pad(previousDate.getMonth() + 1) + '-' + pad(previousDate.getDate());
  const dashboardRange = defaultProductivityDashboardRange();
  if (!S.movementProductivityDate) {
    S.movementProductivityDate = date;
    S.movementProductivityFilters = { teamLeader: '', shiftType: '', activityStatuses: [], startHour: 0, endHour: 23 };
  }
  if (!S.grProcessingDate) S.grProcessingDate = date;
  if (S.productivityDashboardFrom !== dashboardRange.from || S.productivityDashboardTo !== dashboardRange.to) {
    S.productivityDashboardFrom = dashboardRange.from;
    S.productivityDashboardTo = dashboardRange.to;
  }

  // Let the visible/overall dashboard finish before starting competing reports.
  const sessionToken = S.token;
  await loadOverallProductivityData(dashboardRange.from, dashboardRange.to);
  if (S.token !== sessionToken || S.page !== 'dashboard') return;
  if (!S.movementProductivityData && !S.movementProductivityLoading) {
    loadMovementProductivityReport(S.movementProductivityDate);
  }
  if (!S.grProcessingData && !S.grProcessingLoading) {
    UI.loadGrProcessingDashboard(S.grProcessingDate);
  }
}

/* Section refreshes (setHtml of the original). */
function renderPending() { setHtml('r_pending'); }
function renderIncidentList() { S.images = {}; setHtml('incList'); }
function renderAreaList() { setHtml('areaList'); }

function readIncidentFields(p) {
  return { title: val(p + 'title'), type: val(p + 'type'), severity: val(p + 'severity'), location: val(p + 'area'), occurredAt: readDt(p + 'dt'),
    description: val(p + 'desc'), assignedTeamLeaderNumber: val(p + 'leader') };
}

function excelSaved(fileName) { flash('success', 'Excel file downloaded: ' + fileName); }
const REPORT_PAGES = new Set(['empReport', 'dailyReport', 'extReport', 'fteReport']);
function scrollPageToTop() { window.scrollTo(0, 0); }
function loadProductivitySearchPage(page) {
  if (S.productivitySearchLoading) return;
  S.productivitySearchLoading = true;
  update();
  act(async () => {
    try {
      S.productivitySearchResult = await rpc('svcSearchProductivity', S.productivityQuery, S.productivityFrom, S.productivityTo, page);
    } finally {
      S.productivitySearchLoading = false;
      update();
    }
  }, 'Searching productivity data...');
}
function loadGrActivitySearchPage(page) {
  if (S.grActivitySearchLoading) return;
  S.grActivitySearchLoading = true;
  update();
  act(async () => {
    try {
      S.grActivitySearchResult = await rpc('svcSearchGrActivity', S.grActivityQuery, S.grActivityFrom, S.grActivityTo, page);
    } finally {
      S.grActivitySearchLoading = false;
      update();
    }
  }, 'Searching GR Activity data...');
}

function appRouteState(page, dash = S.dash, options = {}) {
  const routeOptions = {};
  for (const key of ['employeeNumber', 'date', 'from', 'to', 'returnTo']) {
    if (options[key] !== undefined) routeOptions[key] = options[key];
  }
  return { gsfWmsRoute: { page, dash, options: routeOptions } };
}

function pushAppRoute(page, dash = S.dash, options = {}) {
  if (typeof window === 'undefined' || !window.history?.pushState) return;
  const state = appRouteState(page, dash, options);
  if (JSON.stringify(window.history.state?.gsfWmsRoute) === JSON.stringify(state.gsfWmsRoute)) return;
  window.history.pushState(state, '', window.location.href);
}

function replaceAppRoute(page, dash = S.dash) {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  window.history.replaceState(appRouteState(page, dash), '', window.location.href);
}

export const UI = {
  go(page, options = {}) {
    if (S.page === 'operatorProductivity' && page !== S.page) operatorAutocomplete.cancel();
    if (S.page === 'grActivityOperatorProductivity' && page !== S.page) grOperatorAutocomplete.cancel();
      if (page === 'grActivityUpload' && !isManagerAccount(S.account)) page = 'dashboard';
    act(async () => {
      scrollPageToTop();
      if (page !== S.page) clearFlash();
      const isOperatorProductivityPage = page === 'operatorProductivity' || page === 'grActivityOperatorProductivity';
      if (!isOperatorProductivityPage || !options.employeeNumber) S.account = await requireAccount();
      if (page === 'employees' && S.account.role !== ROLE.SUPER_ADMIN && S.account.role !== ROLE.TEAM_LEADER) page = 'dashboard';
      if ((page === 'areas' || page === 'locationTypes') && !isManagerAccount(S.account) && S.account.role !== ROLE.TEAM_LEADER) page = 'dashboard';
      if ((page === 'addEmployee' || page === 'empTypes' || page === 'shifts' || page === 'finances' || page === 'skills' || page === 'attendanceStatuses') && !isManagerAccount(S.account) && S.account.role !== ROLE.TEAM_LEADER) page = 'dashboard';
      if (page === 'incidentCategories' && !isManagerAccount(S.account)) page = 'dashboard';
      if ((page === 'planningModelMetrics' || page === 'planningModel' || page === 'newPlanningModel') && !isManagerAccount(S.account)) page = 'dashboard';
      if (page === 'tlFunctions' && !isManagerAccount(S.account)) page = 'dashboard';
      if (page === 'operatorTargets' && !isManagerAccount(S.account)) page = 'dashboard';
      if (page === 'productivityUpload' && !isManagerAccount(S.account)) page = 'dashboard';
      if (page === 'operatorProductivity' && !isManagerAccount(S.account) && S.account.role !== ROLE.TEAM_LEADER) page = 'dashboard';
      if (page === 'grActivityOperatorProductivity' && !isManagerAccount(S.account) && S.account.role !== ROLE.TEAM_LEADER) page = 'dashboard';
      if (page === 'locations' && !isManagerAccount(S.account)) page = 'dashboard';
      if (page === 'attendance' && S.account.role !== ROLE.TEAM_LEADER && !isManagerAccount(S.account)) page = 'dashboard';
      if ((page === 'empReport' || page === 'dailyReport' || page === 'extReport' || page === 'fteReport') && S.account.role !== ROLE.TEAM_LEADER && !isManagerAccount(S.account)) page = 'dashboard';
      if (!options.skipHistory) pushAppRoute(page, S.dash, options);
      S.operatorProductivityReturnTo = page === 'operatorProductivity' && options.returnTo === 'movementProductivity'
        ? 'movementProductivity'
        : '';
      if (page === 'productivityUpload') {
        const today = dayKey(new Date());
        if (!S.productivityFrom) S.productivityFrom = today;
        if (!S.productivityTo) S.productivityTo = today;
      }
      if (page === 'grActivityUpload') {
        const today = dayKey(new Date());
        if (!S.grActivityFrom) S.grActivityFrom = today;
        if (!S.grActivityTo) S.grActivityTo = today;
      }
      if (page === 'operatorProductivity') {
        operatorAutocomplete.cancel();
        if (S.operatorProductivitySuggestTimer) clearTimeout(S.operatorProductivitySuggestTimer);
        S.operatorProductivitySuggestTimer = null;
        const today = dayKey(new Date());
        const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(options.date || '') ? options.date : today;
        S.operatorProductivityQuery = options.employeeNumber || '';
        S.operatorProductivitySelectedEmployee = null;
        S.operatorProductivitySuggestions = [];
        S.operatorProductivityFrom = selectedDate;
        S.operatorProductivityTo = selectedDate;
        S.operatorProductivityData = null;
      }
      if (page === 'grActivityOperatorProductivity') {
        grOperatorAutocomplete.cancel();
        if (S.grOperatorProductivitySuggestTimer) clearTimeout(S.grOperatorProductivitySuggestTimer);
        S.grOperatorProductivitySuggestTimer = null;
        const today = dayKey(new Date());
        const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(options.date || '') ? options.date : today;
        S.grOperatorProductivityQuery = options.employeeNumber || ''; S.grOperatorProductivitySelectedEmployee = null;
        S.grOperatorProductivitySuggestions = []; S.grOperatorProductivityFrom = /^\d{4}-\d{2}-\d{2}$/.test(options.from || '') ? options.from : selectedDate;
        S.grOperatorProductivityTo = /^\d{4}-\d{2}-\d{2}$/.test(options.to || '') ? options.to : selectedDate; S.grOperatorProductivityData = null;
      }
      if (page === 'attendance') {
        S.attendanceAt = localDateTimeValue(new Date());
        S.attendanceLeaderNumber = S.account.role === ROLE.TEAM_LEADER ? S.account.employeeNumber : '';
      }
      if (page !== 'locations') S.locationEditId = '';
      if (page !== 'areas') S.areaEditId = '';
      if (page !== 'locationTypes') S.locationTypeEditId = '';
      if (page !== 'operatorTargets') S.operatorTargetEditId = '';
      S.page = page; S.editing = null;
      if (NAV_GROUP_OF[page]) S.navOpen[NAV_GROUP_OF[page]] = true;
      if (!isOperatorProductivityPage) await reload();
      if (page === 'employees') S.empEdit = -1;
      if (page === 'employees') S.employees = await rpc('svcListEmployees');
      if (page === 'empReport') {
        S.repEmployees = await rpc('svcEmployeeOverview');
        if (S.repNumber) {
          try { S.repData = await rpc('svcEmployeeReport', S.repNumber); } catch (gone) { S.repNumber = ''; S.repData = null; }
        }
      }
      if (page === 'tlFunctions') { S.tlLeader = ''; S.tlBudget = ''; S.tlRevised = ''; S.tlUpdatedAt = ''; S.tlEditing = false; S.tlFormVersion++; S.tlList = await rpc('svcListTeamLeaderBudgets'); }
      if (page === 'planningModel') {
        const now = new Date(), yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        S.planningModelFrom = localDateTimeValue(yesterday).slice(0, 10) + 'T00:00';
        S.planningModelTo = localDateTimeValue(now);
        S.planningModelLeaders = S.leaders.map(leader => leader.number);
        S.planningModelWindows = {};
        for (const metric of S.planningMetrics) S.planningModelWindows[metric.id] = /holiday|absence|staffing gap|planned/i.test(metric.name) ? 'Today' : 'Previous Day';
        S.planningModelData = null;
        await UI.loadPlanningModel();
      }
      if (page === 'operatorTargets') {
        S.operatorTargetEditId = '';
        S.operatorTargets = await rpc('svcListOperatorTargets');
        S.operatorTargetFormVersion++;
      }
      if (page === 'locations') { S.locations = await rpc('svcListLocations'); S.locationImportResult = null; S.locationFileName = ''; }
      if (page === 'dailyReport') {
        if (!S.drDate) S.drDate = dayKey(new Date());
        S.drData = await rpc('svcDailyAttendance', S.drDate);
      }
      if (page === 'fteReport') {
        if (!S.fteTo) S.fteTo = dayKey(new Date());
        if (!S.fteFrom) S.fteFrom = dayKey(new Date());
        S.fteData = await rpc('svcFteReport', S.fteFrom, S.fteTo);
      }
      if (page === 'extReport') {
        if (!S.exTo) S.exTo = dayKey(new Date());
        if (!S.exFrom) S.exFrom = dayKey(daysAgo(6));
        S.exData = await rpc('svcExtendedAttendance', S.exFrom, S.exTo);
      }
      if (page === 'operatorProductivity' && options.employeeNumber) {
        const employeeNumber = String(options.employeeNumber).toUpperCase();
        const cachedEmployee = S.workforce.find(employee => String(employee.employeeNumber).toUpperCase() === employeeNumber);
        const suggestions = cachedEmployee ? [] : await rpc('svcSuggestOperatorProductivityEmployees', options.employeeNumber);
        const selected = cachedEmployee
          ? { number: cachedEmployee.employeeNumber, name: cachedEmployee.name, shift: cachedEmployee.shift, shiftTime: cachedEmployee.shiftTime }
          : suggestions.find(employee => employee.number.toUpperCase() === employeeNumber);
        if (!selected) {
          flash('danger', 'This operator is not available in Operator Productivity.');
        } else {
          S.operatorProductivitySelectedEmployee = selected;
          S.operatorProductivityQuery = selected.number;
          if (String(selected.shift || '').trim() && /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.test(String(selected.shiftTime || '').trim())) {
            S.operatorProductivityLoading = true;
            try {
              S.operatorProductivityData = await rpc('svcOperatorProductivity', S.operatorProductivityFrom, S.operatorProductivityTo, selected.number);
            } finally {
              S.operatorProductivityLoading = false;
            }
          }
        }
      }
      if (page === 'grActivityOperatorProductivity' && options.employeeNumber) {
        const employeeNumber = String(options.employeeNumber).toUpperCase();
        const cachedEmployee = S.workforce.find(employee => String(employee.employeeNumber).toUpperCase() === employeeNumber);
        const suggestions = cachedEmployee ? [] : await rpc('svcSuggestGrActivityEmployees', options.employeeNumber);
        const selected = cachedEmployee
          ? { number: cachedEmployee.employeeNumber, name: cachedEmployee.name, shift: cachedEmployee.shift, shiftTime: cachedEmployee.shiftTime }
          : suggestions.find(employee => employee.number.toUpperCase() === employeeNumber);
        if (!selected) {
          flash('danger', 'This operator is not available in Operator Productivity - GR Activity.');
        } else if (!String(selected.shift || '').trim() || !/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.test(String(selected.shiftTime || '').trim())) {
          flash('danger', 'This operator has no assigned shift or valid shift hours.');
        } else {
          S.grOperatorProductivitySelectedEmployee = selected;
          S.grOperatorProductivityQuery = selected.number;
          S.grOperatorProductivityLoading = true;
          try {
            S.grOperatorProductivityData = await rpc('svcGrActivityOperatorProductivity', S.grOperatorProductivityFrom, S.grOperatorProductivityTo, selected.number);
          } finally {
            S.grOperatorProductivityLoading = false;
          }
        }
      }
      render();
    }, 'Loading...');
  },
  restoreHistoryRoute(route) {
    if (!route || typeof route.page !== 'string') return;
    const options = { ...(route.options || {}), skipHistory: true };
    if (route.page === 'dashboard') return UI.dash(route.dash || 'employees', options);
    return UI.go(route.page, options);
  },
  openMovementOperatorProductivity(operator, date) {
    UI.go('operatorProductivity', { employeeNumber: operator.employeeNumber, date, returnTo: 'movementProductivity' });
  },
  openGrProcessingOperatorProductivity(operator, date) {
    UI.go('grActivityOperatorProductivity', { employeeNumber: operator.employeeNumber, date });
  },
  returnToMovementProductivity() {
    if (S.operatorProductivityReturnTo !== 'movementProductivity') return;
    S.operatorProductivityReturnTo = '';
    S.page = 'dashboard';
    S.dash = 'productivity';
    replaceAppRoute('dashboard', 'productivity');
    S.productivityDashboardTab = 'movement';
    UI.loadMovementProductivityDashboard();
    scrollPageToTop();
    render();
  },

  exLast52() {
    const to = new Date(), from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 363);
    act(async () => {
      scrollPageToTop();
      S.exData = await rpc('svcExtendedAttendance', dayKey(from), dayKey(to));
      S.exFrom = dayKey(from); S.exTo = dayKey(to);
      renderPage();
    }, 'Loading attendance...');
  },

  exShow() {
    const from = readDate('ex_from'), to = readDate('ex_to');
    if (!from || !to) { flash('danger', 'Choose a valid From and To date.'); return; }
    if (from > to) { flash('danger', 'The From date must be on or before the To date.'); return; }
    act(async () => {
      scrollPageToTop();
      S.exData = await rpc('svcExtendedAttendance', from, to);
      S.exFrom = from; S.exTo = to;
      renderPage();
    }, 'Loading attendance...');
  },

  fteShow() {
    const from = readDate('fte_from'), to = readDate('fte_to');
    if (!from || !to) { flash('danger', 'Choose a valid From and To date.'); return; }
    if (from > to) { flash('danger', 'The From date must be on or before the To date.'); return; }
    act(async () => {
      scrollPageToTop();
      S.fteData = await rpc('svcFteReport', from, to);
      S.fteFrom = from; S.fteTo = to;
      renderPage();
    }, 'Loading FTE report...');
  },

  bfFilter() {
    S.bfQuery = val('bf_q');
    if (S.exData) setHtml('bf_table');
  },

  bfExport() {
    if (!S.exData) { flash('danger', 'Load an extended attendance report before exporting Bradford Factor data.'); return; }
    const employees = bfDetailEmployees(S.exData, S.bfQuery);
    if (!employees.length) { flash('danger', 'There are no Bradford Factor employees to export for this search.'); return; }
    act(async () => { excelSaved(exportBradfordToExcel(S.exData, employees)); }, 'Building Excel file...');
  },

  dashAttendanceToggle(k) {
    S.dashAttendanceOpen[k] = !S.dashAttendanceOpen[k];
    setHtml('dash_att_table');
  },

  drLoad(date) {
    if (!date) { flash('danger', 'Choose a valid date.'); return; }
    act(async () => {
      scrollPageToTop();
      S.drData = await rpc('svcDailyAttendance', date);
      S.drDate = date; S.drLeader = ''; S.drStatus = '';
      renderPage();
    }, 'Loading attendance...');
  },

  drDate() { UI.drLoad(readDate('dr_date')); },
  drToday() { UI.drLoad(dayKey(new Date())); },

  drShift(days) {
    const d = drParseDate(S.drDate || dayKey(new Date()));
    UI.drLoad(dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)));
  },

  drFilter() {
    S.drQuery = val('dr_q'); S.drLeader = val('dr_leader'); S.drStatus = val('dr_status');
    setHtml('dr_table');
  },

  drExport() {
    if (!S.drData || !S.drData.records.length) { flash('danger', 'There are no attendance records to export for this date.'); return; }
    act(async () => { excelSaved(exportAttendanceToExcel(await rpc('svcDailyAttendance', S.drDate))); }, 'Building Excel file...');
  },

  toggleNav(k) {
    S.navOpen[k] = !S.navOpen[k];
    update();
  },

  reportSearch(evt) {
    const query = val('rep_search');
    if (query !== S.repSearch) {
      S.repNumber = '';
      S.repSearch = query;
      setHtml('rep_emp_wrap');
    }
    const matches = reportMatches();
    if (evt && evt.keyCode === 13 && matches.length) UI.reportLoad(matches[0].employeeNumber);
  },

  reportChoose(index) {
    const matches = reportMatches(), employee = matches[Number(index)];
    if (!employee) return;
    S.repSearch = '';
    UI.reportLoad(employee.employeeNumber);
  },

  reportEmployee() {
    const number = S.repNumber, from = readDate('rep_from'), to = readDate('rep_to');
    if (!from || !to) { flash('danger', 'Choose valid From and To dates.'); return; }
    if (from > to) { flash('danger', 'The From date must be on or before the To date.'); return; }
    S.repFrom = from; S.repTo = to;
    if (!number) { flash('danger', 'Select an employee to show the report.'); return; }
    if (S.repData && number === S.repNumber) { renderPage(); scrollPageToTop(); return; }
    UI.reportLoad(number);
  },

  reportLoad(number) {
    act(async () => {
      scrollPageToTop();
      S.account = await requireAccount();
      S.repData = await rpc('svcEmployeeReport', number);
      S.repNumber = S.repData.employee.employeeNumber;
      S.repSearch = '';
      renderPage();
    }, 'Loading report...');
  },

  dash(type, options = {}) {
    if (type === 'productivity') {
      scrollPageToTop();
      if (S.page !== 'dashboard' || currentDashboard() !== type) clearFlash();
      if (!options.skipHistory) pushAppRoute('dashboard', type);
      S.page = 'dashboard';
      S.dash = 'productivity';
      renderPage();
      loadDashboard().then(() => {
        if (S.page === 'dashboard' && currentDashboard() === 'productivity') renderPage();
      }).catch(handleError);
      return;
    }
    act(async () => {
      scrollPageToTop();
      if (S.page !== 'dashboard' || currentDashboard() !== type) clearFlash();
      S.account = await requireAccount();
      S.page = 'dashboard';
      S.dash = type;
      S.dash = currentDashboard();
      if (!options.skipHistory) pushAppRoute('dashboard', S.dash);
      await reload();
      renderPage();
      const layout = $('layout');
      if (layout && layout.className.indexOf('nav-open') >= 0) UI.menu();
    }, 'Loading...');
  },

  loadProductivityDashboard() {
    const from = S.productivityDashboardFrom, to = S.productivityDashboardTo;
    const rangeError = productivityDashboardRangeError(from, to);
    if (rangeError) { flash('danger', rangeError); return; }
    act(async () => {
      S.productivityDashboardLoading = true;
      const requestId = ++productivityDashboardRequestId;
      update();
      try {
        const data = await rpc('svcProductivityDashboard', from, to);
        if (requestId === productivityDashboardRequestId) S.productivityDashboardData = data;
        S.productivityDashboardFrom = from;
        S.productivityDashboardTo = to;
        S.productivityIdealPage = 0;
      } finally {
        if (requestId === productivityDashboardRequestId) S.productivityDashboardLoading = false;
        renderPage();
      }
    }, 'Loading productivity dashboard...');
  },
  productivityDashboardRangeChanged(field, value) {
    if (field === 'from') S.productivityDashboardFrom = value;
    else if (field === 'to') S.productivityDashboardTo = value;
    else return;
    update();
  },
  movementProductivityFilterChanged(name, value) {
    S.movementProductivityFilters = { ...S.movementProductivityFilters, [name]: value };
    update();
  },
  movementProductivityStatusesChanged(values) {
    const all = S.movementProductivityData?.activityStatuses || [];
    const selected = values.length === all.length && all.every(value => values.includes(value)) ? [] : values;
    S.movementProductivityFilters = { ...S.movementProductivityFilters, activityStatuses: selected };
    update();
  },
  movementProductivityDateChanged(date) {
    S.movementProductivityDate = date;
    update();
  },
  loadMovementProductivityDashboard(force = false) {
    if (S.movementProductivityLoading || (!force && S.movementProductivityData)) return;
    return loadMovementProductivityReport(S.movementProductivityDate, force);
  },
  loadGrProcessingDashboard(date = S.grProcessingDate, freezePage = false) {
    if (freezePage && S.grProcessingLoading) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      date = dayKey(yesterday);
    }
    const requestId = ++grProcessingRequestId;
    S.grProcessingDate = date;
    if (S.grProcessingData?.shiftDate !== date) S.grProcessingData = null;
    S.grProcessingLoading = true;
    update();
    const load = async () => {
      try {
        const data = await rpc('svcGrActivityProductivityReport', date, { ...S.grProcessingFilters });
        if (requestId === grProcessingRequestId) S.grProcessingData = data;
      } catch (error) {
        handleError(error);
      } finally {
        if (requestId === grProcessingRequestId) {
          S.grProcessingLoading = false;
          update();
        }
      }
    };
    return freezePage ? act(load, 'Loading GR Processing reports...') : load();
  },
  grProcessingDateChanged(date) {
    S.grProcessingDate = date;
    update();
  },
  grProcessingFilterChanged(name, value) {
    S.grProcessingFilters = { ...S.grProcessingFilters, [name]: value };
    update();
  },

  showAttendanceCoverage() {
    const date = readDate('attendanceDate');
    if (!date) { flash('danger', 'Choose a valid attendance date.'); return; }
    act(async () => {
      S.account = await requireAccount();
      S.attendanceDate = date;
      S.attendanceCoverage = await rpc('svcAttendanceCoverage', date, date);
      setHtml('attendanceCoverageChart');
    }, 'Loading attendance summary...');
  },

  refresh() {
    act(async () => {
      clearFlash();
      if (REPORT_PAGES.has(S.page)) scrollPageToTop();
      S.account = await requireAccount();
      if (S.page === 'dashboard' && currentDashboard() === 'employees') {
        await loadAttendanceCoverage(true);
        renderPage();
      } else if (S.page === 'dashboard' && currentDashboard() === 'productivity') {
        await loadDashboard(true);
        renderPage();
      } else {
        await reload();
        renderPage();
      }
    }, 'Refreshing...');
  },

  attendanceDateChanged(index) {
    const selectedDate = readDate('att_' + index), employee = S.attendance[index];
    if (!selectedDate) return;
    const dateChanged = employee.attendanceDate !== selectedDate;
    employee.attendanceDate = selectedDate;
    if (!dateChanged) return;
    act(async () => {
      S.account = await requireAccount();
      const rows = await rpc('svcListAttendance', selectedDate, S.attendanceAt.substr(11, 5), false, S.attendanceLeaderNumber);
      let saved = null;
      for (let i = 0; i < rows.length; i++) if (rows[i].employeeNumber === employee.employeeNumber) saved = rows[i];
      employee.status = saved ? saved.status : '';
      employee.attendanceTime = saved ? saved.attendanceTime : employee.attendanceTime;
      employee.selected = !!employee.status;
      $('att_status_' + index).value = employee.status;
      $('att_chk_' + index).checked = employee.selected;
      writeTime('att_' + index, employee.attendanceTime);
    }, 'Loading attendance...');
  },

  attendanceStatusChanged(index) {
    const employee = S.attendance[index], status = val('att_status_' + index);
    employee.status = status;
    employee.selected = !!status;
    if (status) {
      employee.attendanceTime = attendanceSlotTime();
      writeTime('att_' + index, employee.attendanceTime);
    }
    $('att_chk_' + index).checked = employee.selected;
  },

  attendanceTimeChanged(index) {
    if (!isManagerAccount(S.account)) return;
    S.attendance[index].attendanceTime = readTime('att_' + index);
  },

  tlLeaderChanged() {
    const number = val('tl_leader');
    act(async () => {
      S.account = await requireAccount();
      S.tlLeader = number; S.tlBudget = ''; S.tlRevised = ''; S.tlUpdatedAt = '';
      S.tlEditing = false; S.tlFormVersion++;
      if (number) {
        const b = await rpc('svcGetTeamLeaderBudget', number);
        S.tlBudget = b.budget; S.tlRevised = b.revised; S.tlUpdatedAt = b.updatedAt;
      }
      renderPage();
    }, 'Loading budget...');
  },

  saveTlBudget() {
    const number = val('tl_leader'), budget = val('tl_budget'), revised = val('tl_revised');
    act(async () => {
      S.account = await requireAccount();
      await rpc('svcSaveTeamLeaderBudget', number, budget, revised);
      S.tlLeader = ''; S.tlBudget = ''; S.tlRevised = ''; S.tlUpdatedAt = ''; S.tlEditing = false; S.tlFormVersion++;
      S.tlList = await rpc('svcListTeamLeaderBudgets');
      renderPage();
      flash('success', 'Head count budget saved.');
    }, 'Saving budget...');
  },

  tlEdit(index) {
    act(async () => {
      S.account = await requireAccount();
      const row = S.tlList[index];
      if (!row) return;
      S.tlLeader = row.leaderNumber; S.tlBudget = String(row.budget); S.tlRevised = String(row.revised); S.tlUpdatedAt = row.updatedAt; S.tlEditing = true; S.tlFormVersion++;
      renderPage();
      scrollPageToTop();
    }, 'Loading budget...');
  },
  cancelTlEdit() {
    S.tlLeader = ''; S.tlBudget = ''; S.tlRevised = ''; S.tlUpdatedAt = ''; S.tlEditing = false; S.tlFormVersion++;
    renderPage();
  },
  deleteTlBudget(leaderNumber) {
    act(async () => {
      await rpc('svcDeleteTeamLeaderBudget', leaderNumber);
      S.tlList = await rpc('svcListTeamLeaderBudgets');
      if (S.tlLeader === leaderNumber) {
        S.tlLeader = ''; S.tlBudget = ''; S.tlRevised = ''; S.tlUpdatedAt = ''; S.tlEditing = false; S.tlFormVersion++;
      }
      renderPage();
      flash('success', 'Team leader budget deleted.');
    }, 'Deleting budget...');
  },

  saveOperatorTarget() {
    const id = S.operatorTargetEditId;
    const target = {
      code: val('ot_code'),
      fromLocationType: val('ot_from'),
      toLocationType: val('ot_to'),
      primaryTarget: val('ot_primary'),
      secondaryTarget: val('ot_secondary')
    };
    act(async () => {
      await rpc('svcSaveOperatorTarget', id, target);
      S.operatorTargets = await rpc('svcListOperatorTargets');
      S.operatorTargetEditId = '';
      S.operatorTargetFormVersion++;
      renderPage();
      flash('success', id ? 'Operator target updated.' : 'Operator target saved.');
    }, id ? 'Updating operator target...' : 'Saving operator target...');
  },
  editOperatorTarget(id) {
    S.operatorTargetEditId = id;
    S.operatorTargetFormVersion++;
    renderPage();
    scrollPageToTop();
  },
  cancelOperatorTargetEdit() {
    S.operatorTargetEditId = '';
    S.operatorTargetFormVersion++;
    renderPage();
  },

  attendanceLeaderChanged() {
    const number = val('attendanceLeader');
    act(async () => {
      S.account = await requireAccount();
      S.attendanceLeaderNumber = number;
      S.attendanceAt = localDateTimeValue(new Date());
      S.attendance = number ? await rpc('svcListAttendance', S.attendanceAt.substr(0, 10), S.attendanceAt.substr(11, 5), false, number) : [];
      renderPage();
    }, 'Loading team attendance...');
  },

  saveAttendance() {
    const records = [];
    for (let i = 0; i < S.attendance.length; i++) {
      if (!$('att_chk_' + i).checked) continue;
      const date = readDate('att_' + i), name = S.attendance[i].name || S.attendance[i].employeeNumber;
      if (!date) { flash('danger', 'Choose a valid date for ' + name + '.'); return; }
      if (!val('att_status_' + i)) { flash('danger', 'Select an attendance type for ' + name + '.'); return; }
      records.push({ employeeNumber: S.attendance[i].employeeNumber, date, time: readTime('att_' + i), status: val('att_status_' + i) });
    }
    if (!records.length) { flash('danger', 'Tick at least one employee to save.'); return; }
    act(async () => {
      S.account = await requireAccount();
      const leaderNumber = S.account.role === ROLE.TEAM_LEADER ? S.account.employeeNumber : S.attendanceLeaderNumber;
      if (!leaderNumber) throw appError('Select a team leader before saving attendance.');
      await rpc('svcSaveAttendance', records, leaderNumber);
      S.attendanceAt = localDateTimeValue(new Date());
      S.attendance = await rpc('svcListAttendance', S.attendanceAt.substr(0, 10), S.attendanceAt.substr(11, 5), false, leaderNumber);
      renderPage();
      flash('success', 'Attendance saved for ' + records.length + ' employee(s).');
    }, 'Saving attendance...');
  },

  home() {
    act(async () => {
      scrollPageToTop();
      clearFlash();
      S.account = await requireAccount();
      S.page = 'dashboard';
      S.dash = 'employees';
      replaceAppRoute('dashboard', 'employees');
      S.editing = null;
      await reload();
      render();
    }, 'Loading...');
  },

  menu() {
    const el = $('layout');
    el.className = el.className.indexOf('nav-open') >= 0 ? 'layout' : 'layout nav-open';
  },

  showPassword(on) { $('l_pass').type = on ? 'text' : 'password'; },

  login() {
    const user = val('l_user'), pass = val('l_pass'), remember = $('l_remember').checked;
    act(async () => { await UI.signedIn(await rpc('svcLogin', user, pass, remember)); }, 'Signing in...');
  },

  async signedIn(result) {
    S.account = result.account;
    S.token = result.token;
    if (result.token) saveToken(result.token, !!result.remember); else clearToken();
    S.productivityDashboardFrom = ''; S.productivityDashboardTo = ''; S.productivityDashboardData = null;
    S.productivityDashboardLoading = false;
    productivityDashboardRequestId++;
    S.movementProductivityDate = ''; S.movementProductivityData = null; S.movementProductivityLoading = false;
    S.grProcessingDate = ''; S.grProcessingData = null; S.grProcessingLoading = false;
    movementProductivityRequestId++;
    grProcessingRequestId++;
    S.page = 'dashboard';
    S.dash = S.account.role === ROLE.NORMAL_USER ? 'incidents' : 'employees';
    replaceAppRoute('dashboard', S.dash);
    await reload();
    render();
    window.scrollTo(0, 0);
    const sessionToken = S.token;
    window.setTimeout(() => {
      if (S.token === sessionToken) preloadProductivityTabs();
    }, 0);
  },

  logout() {
    operatorAutocomplete.cancel();
    grOperatorAutocomplete.cancel();
    const token = S.token;
    if (token) rpc('svcEndSession', token).catch(() => { /* session row already gone */ });
    clearToken();
    S.account = null; S.token = null; S.dash = ''; S.summary = null; S.workforce = []; S.workforceAtt = null;
    S.repEmployees = []; S.repSearch = ''; S.repNumber = ''; S.repData = null; S.repFrom = ''; S.repTo = ''; S.navOpen = {};
    S.drDate = ''; S.drData = null; S.drQuery = ''; S.drLeader = ''; S.drStatus = '';
    S.exFrom = ''; S.exTo = ''; S.exData = null; S.bfQuery = ''; S.fteFrom = ''; S.fteTo = ''; S.fteData = null;
    S.dashAttendance = null; S.dashAttendanceOpen = {};
    S.tlLeader = ''; S.tlBudget = ''; S.tlRevised = ''; S.tlUpdatedAt = ''; S.tlList = [];
    S.page = 'dashboard';
    replaceAppRoute('dashboard', S.dash);
    render();
  },

  exportExcel() {
    act(async () => { excelSaved(exportIncidentsToExcel(S.incidents, isManagerAccount(S.account) ? 'All incidents' : 'Own incidents')); }, 'Building Excel file...');
  },

  openIncident(id) { S.open[id] = true; UI.go('log'); },

  pickFiles(input) {
    const files = input.files;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (S.pending.length >= MAX_IMAGES) { flash('danger', 'You can attach up to ' + MAX_IMAGES + ' images.'); continue; }
      if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type.toLowerCase())) { flash('danger', file.name + ' must be a PNG, JPEG, GIF, or WebP image.'); continue; }
      if (file.size > MAX_IMAGE_SIZE) { flash('danger', file.name + ' is larger than 8 MB.'); continue; }
      const reader = new FileReader();
      reader.onload = function () {
        const result = String(reader.result);
        S.pending.push({ name: file.name, type: file.type, size: file.size, base64: result.substr(result.indexOf(',') + 1) });
        renderPending();
      };
      reader.readAsDataURL(file);
    }
    input.value = '';
  },
  removePending(index) { S.pending.splice(index, 1); renderPending(); },

  submitReport() {
    const report = readIncidentFields('r_');
    if (!report.occurredAt) { flash('danger', 'Choose a valid date for the incident.'); return; }
    act(async () => {
      await rpc('svcSaveIncident', report, S.pending);
      S.pending = [];
      pushAppRoute('log', S.dash);
      S.page = 'log'; S.filterText = ''; S.filterStatus = '';
      await reload();
      render();
      flash('success', 'Incident report submitted.');
    }, 'Saving report...');
  },

  filter() { S.filterText = val('f_text'); S.filterStatus = val('f_status'); renderIncidentList(); },
  toggle(id) { S.open[id] = !S.open[id]; if (!S.open[id] && S.editing === id) S.editing = null; renderIncidentList(); },
  edit(id) { S.editing = id; renderIncidentList(); },
  cancelEdit() { S.editing = null; renderIncidentList(); },

  saveEdit(id) {
    const fields = readIncidentFields('e_');
    if (!fields.occurredAt) { flash('danger', 'Choose a valid date for the incident.'); return; }
    act(async () => {
      await rpc('svcUpdateIncident', id, fields);
      S.editing = null; await reload(); renderIncidentList();
      flash('success', 'Incident updated.');
    }, 'Saving...');
  },

  review(id, status) {
    const comment = val('rc_' + id);
    act(async () => {
      await rpc('svcReviewIncident', id, status, comment);
      await reload(); renderIncidentList();
      flash('success', status === 'Reviewed' ? 'Incident marked as reviewed.' : 'Incident reopened.');
    }, 'Saving review...');
  },

  remove(id) {
    act(async () => {
      await rpc('svcDeleteIncident', id);
      await reload(); renderIncidentList();
      flash('success', 'Incident deleted.');
    }, 'Deleting...');
  },

  showImages(id) {
    let incident = null;
    for (let i = 0; i < S.incidents.length; i++) if (S.incidents[i].id === id) incident = S.incidents[i];
    if (!incident) return;
    act(async () => {
      const srcs = await Promise.all(incident.images.map(image => rpc('svcImageDataUri', image)));
      S.images[id] = incident.images.map((image, k) => ({ name: image.name, src: srcs[k] }));
      update();
    }, 'Loading attachments...');
  },

  editEmployee(index) {
    const previous = S.empEdit;
    S.empEdit = index;
    render();
    const target = index >= 0 ? $('empEditCard') : $('emRow_' + previous);
    if (target && target.scrollIntoView) target.scrollIntoView(true);
    else window.scrollTo(0, 0);
    if (index >= 0) {
      const first = $('ee_name');
      try { if (first) first.focus(); } catch (ignore) { /* not focusable yet */ }
    }
  },

  employeeStatusChanged() {
    const active = $('ee_isActive').checked, reason = $('ee_inactiveReason');
    if (!reason) return;
    reason.disabled = active;
    reason.required = !active;
    if (active) reason.value = '';
  },

  deleteEmployee(index) {
    const e = S.employees[index];
    if (!e) return;
    act(async () => {
      await rpc('svcDeleteEmployee', e.username);
      S.empEdit = -1;
      S.employees = await rpc('svcListEmployees');
      render();
      flash('success', 'Employee deleted.');
    }, 'Deleting...');
  },

  saveEmployee() {
    const e = S.employees[S.empEdit];
    if (!e) return;
    const teamLeader = S.account.role === ROLE.TEAM_LEADER;
    const updates = { employeeNumber: teamLeader ? e.employeeNumber : val('ee_number'), username: teamLeader ? e.username : val('ee_username'), employeeName: val('ee_name'), telephone: val('ee_phone'), contactEmail: val('ee_email'), role: teamLeader ? e.role : val('ee_role'), isActive: $('ee_isActive').checked, inactiveReason: val('ee_inactiveReason') };
    for (let i = 0; i < EMPLOYEE_EXTRA_FIELDS.length; i++) if (!teamLeader || (EMPLOYEE_EXTRA_FIELDS[i].key !== 'reportingLine' && EMPLOYEE_EXTRA_FIELDS[i].key !== 'reportingManager')) updates[EMPLOYEE_EXTRA_FIELDS[i].key] = val('ee_' + EMPLOYEE_EXTRA_FIELDS[i].key);
    act(async () => {
      await rpc('svcUpdateEmployee', e.username, updates);
      S.account = await requireAccount();
      S.empEdit = -1;
      const [employees, leaders, managers] = await Promise.all([rpc('svcListEmployees'), rpc('svcTeamLeaders'), rpc('svcManagers')]);
      S.employees = employees; S.leaders = leaders; S.managers = managers;
      render();
      flash('success', 'Employee updated.');
    }, 'Saving...');
  },

  searchEmployees() {
    S.empSearch = trim(val('empSearch'));
    const q = S.empSearch.toLowerCase();
    let shown = 0;
    for (let i = 0; i < S.employees.length; i++) {
      const row = $('emRow_' + i), match = !q || employeeSearchText(S.employees[i]).indexOf(q) >= 0;
      if (row) row.style.display = match ? '' : 'none';
      if (match) shown++;
    }
    $('empNoMatch').style.display = shown ? 'none' : '';
  },

  editShiftChanged() {
    const name = val('ee_shift');
    let time = '';
    for (let i = 0; i < S.shifts.length; i++) if (S.shifts[i].name === name) time = S.shifts[i].time;
    $('ee_shiftTime').value = time;
  },

  createEmployee() {
    const form = { employeeNumber: val('ne_number'), username: val('ne_username'), employeeName: val('ne_name'), telephone: val('ne_phone'), contactEmail: val('ne_email'), role: val('ne_role'), password: val('ne_pass') };
    for (let i = 0; i < EMPLOYEE_EXTRA_FIELDS.length; i++) form[EMPLOYEE_EXTRA_FIELDS[i].key] = val('ne_' + EMPLOYEE_EXTRA_FIELDS[i].key);
    act(async () => {
      await rpc('svcCreateEmployee', form);
      render();
      flash('success', 'Employee ' + trim(form.employeeNumber).toUpperCase() + ' created.');
    }, 'Creating employee...');
  },

  employeeTemplate() {
    act(async () => { flash('success', 'Template downloaded: ' + saveEmployeeTemplate()); }, 'Building template...');
  },

  importEmployees() {
    const input = $('ne_file'), file = input && input.files && input.files[0];
    if (!file) { flash('danger', 'Choose an .xlsx file first.'); return; }
    if (!/\.xlsx$/i.test(file.name)) { flash('danger', 'Only .xlsx files are supported.'); return; }
    act(async () => {
      S.importResult = await rpc('svcImportEmployees', await readEmployeeSheet(file));
      setHtml('importResult');
    }, 'Importing employees...');
  },

  editAttendanceStatus(index) {
    S.attendanceStatusEdit = index;
    renderPage();
    const codeInput = $('ats_code');
    const formCard = codeInput && codeInput.closest('.m-card');
    if (formCard && formCard.scrollIntoView) formCard.scrollIntoView({ block: 'start' });
    try { if (codeInput) codeInput.focus(); } catch (ignore) { /* not focusable yet */ }
  },
  cancelAttendanceStatusEdit() {
    S.attendanceStatusEdit = -1;
    renderPage();
  },
  saveAttendanceStatus() {
    const code = val('ats_code'), description = val('ats_description'), index = S.attendanceStatusEdit;
    act(async () => {
      if (index >= 0 && S.attendanceStatuses[index]) await rpc('svcUpdateAttendanceStatus', S.attendanceStatuses[index].id, code, description);
      else await rpc('svcAddAttendanceStatus', code, description);
      S.attendanceStatuses = await rpc('svcListAttendanceStatuses');
      S.attendanceStatusEdit = -1;
      renderPage();
      flash('success', index >= 0 ? 'Attendance status updated.' : 'Attendance status added.');
    }, 'Saving attendance status...');
  },
  deleteAttendanceStatus(id) {
    act(async () => {
      await rpc('svcDeleteAttendanceStatus', id);
      S.attendanceStatuses = await rpc('svcListAttendanceStatuses');
      S.attendanceStatusEdit = -1;
      renderPage();
      flash('success', 'Attendance status deleted.');
    }, 'Deleting attendance status...');
  },

  addSkill() { masterAdd('svcAddSkill', 'svcListSkills', 'skills', val('sk_name'), 'Skill/Task entry added.'); },
  deleteSkill(id) { masterDelete('svcDeleteSkill', 'svcListSkills', 'skills', id, 'Skill/Task entry deleted.'); },
  addFinance() { masterAdd('svcAddFinance', 'svcListFinance', 'finances', val('fn_name'), 'Finance entry added.'); },
  deleteFinance(id) { masterDelete('svcDeleteFinance', 'svcListFinance', 'finances', id, 'Finance entry deleted.'); },
  editIncidentCategory(id) {
    S.incidentCategoryEditId = id;
    renderPage();
    const input = $('ic_name');
    if (input && input.scrollIntoView) input.scrollIntoView({ block: 'center' });
    if (input) input.focus();
  },
  cancelIncidentCategoryEdit() { S.incidentCategoryEditId = ''; renderPage(); },
  saveIncidentCategory() {
    const id = S.incidentCategoryEditId, name = val('ic_name');
    act(async () => {
      if (id) await rpc('svcUpdateIncidentCategory', id, name);
      else await rpc('svcAddIncidentCategory', name);
      S.incidentCategories = await rpc('svcListIncidentCategories');
      S.incidentCategoryEditId = '';
      renderPage();
      flash('success', id ? 'Incident category updated.' : 'Incident category added.');
    }, 'Saving incident category...');
  },
  deleteIncidentCategory(id) { masterDelete('svcDeleteIncidentCategory', 'svcListIncidentCategories', 'incidentCategories', id, 'Incident category deleted.'); },
  editPlanningModelMetric(id) {
    S.planningMetricEditId = id;
    renderPage();
    const input = $('pmm_name');
    const card = input && input.closest('.m-card');
    if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start' });
    if (input) input.focus();
  },
  cancelPlanningModelMetricEdit() {
    S.planningMetricEditId = '';
    renderPage();
  },
  savePlanningModelMetric() {
    const name = val('pmm_name').trim(), order = val('pmm_order'), id = S.planningMetricEditId;
    act(async () => {
      if (id) await rpc('svcUpdatePlanningModelMetric', id, name, order);
      else await rpc('svcAddPlanningModelMetric', name, order);
      S.planningMetrics = await rpc('svcListPlanningModelMetrics');
      S.planningMetricEditId = '';
      renderPage();
      flash('success', id ? 'Planning Model Metric updated.' : 'Planning Model Metric added.');
    }, 'Saving...');
  },
  deletePlanningModelMetric(id) {
    act(async () => {
      await rpc('svcDeletePlanningModelMetric', id);
      S.planningMetrics = await rpc('svcListPlanningModelMetrics');
      if (S.planningMetricEditId === id) S.planningMetricEditId = '';
      renderPage();
      flash('success', 'Planning Model Metric deleted.');
    }, 'Deleting...');
  },
  planningModelToggleLeader(number) {
    const selected = new Set(S.planningModelLeaders);
    if (selected.has(number)) selected.delete(number); else selected.add(number);
    S.planningModelLeaders = S.leaders.map(leader => leader.number).filter(value => selected.has(value));
    update();
  },
  planningModelSelectAllLeaders(selected) {
    S.planningModelLeaders = selected ? S.leaders.map(leader => leader.number) : [];
    update();
  },
  planningModelWindowChanged(id, value) {
    S.planningModelWindows = { ...S.planningModelWindows, [id]: value };
    update();
  },
  planningModelValueChanged(id, field, value) {
    S.planningModelManualValues = {
      ...S.planningModelManualValues,
      [id]: { ...(S.planningModelManualValues[id] || {}), [field]: value }
    };
    update();
  },
  savePlanningModelValues() {
    const from = S.planningModelFrom, to = S.planningModelTo;
    act(async () => {
      await rpc('svcSavePlanningModelValues', from, to, S.planningModelLeaders, S.planningModelWindows, S.planningModelManualValues);
      S.planningModelData = await rpc('svcPlanningModel', from, to, S.planningModelLeaders, S.planningModelWindows);
      flash('success', 'Planning Model values saved.');
    }, 'Saving Planning Model values...');
  },
  planningModelRangeChanged() {
    S.planningModelFrom = val('pm_from');
    S.planningModelTo = val('pm_to');
    update();
  },
  loadPlanningModel() {
    const from = val('pm_from') || S.planningModelFrom;
    const to = val('pm_to') || S.planningModelTo;
    if (!from || !to || from > to) { flash('danger', 'Choose a valid From and To date/time range.'); return; }
    S.planningModelFrom = from;
    S.planningModelTo = to;
    act(async () => {
      S.planningModelLoading = true;
      update();
      try {
        S.planningModelData = await rpc('svcPlanningModel', from, to, S.planningModelLeaders, S.planningModelWindows);
        S.planningModelManualValues = Object.fromEntries(S.planningModelData.metrics.map(metric => [
          metric.id,
          {
            plannedScheduled: /planned lines|planned units|planned replenishments/i.test(metric.name) ? metric.plannedScheduled ?? '' : '',
            actual: metric.actual ?? '',
            target: metric.target ?? ''
          }
        ]));
      } finally {
        S.planningModelLoading = false;
        update();
      }
    }, 'Loading Planning Model...');
  },
  addEmpType() { masterAdd('svcAddEmploymentType', 'svcListEmploymentTypes', 'empTypes', val('mt_name'), 'Core/Agency entry added.'); },
  deleteEmpType(id) { masterDelete('svcDeleteEmploymentType', 'svcListEmploymentTypes', 'empTypes', id, 'Core/Agency entry deleted.'); },
  addShift() {
    const name = val('sh_name'), time = pad(+val('sh_s_h')) + ':' + pad(+val('sh_s_i')) + '-' + pad(+val('sh_e_h')) + ':' + pad(+val('sh_e_i'));
    act(async () => {
      await rpc('svcAddShift', name, time);
      S.shifts = await rpc('svcListShifts');
      render();
      flash('success', 'Shift added.');
    }, 'Saving...');
  },
  deleteShift(id) {
    act(async () => {
      await rpc('svcDeleteShift', id);
      S.shifts = await rpc('svcListShifts');
      render();
      flash('success', 'Shift deleted.');
    }, 'Deleting...');
  },
  shiftChanged() {
    const name = val('ne_shift');
    let time = '';
    for (let i = 0; i < S.shifts.length; i++) if (S.shifts[i].name === name) time = S.shifts[i].time;
    $('ne_shiftTime').value = time;
  },

  saveArea() {
    const name = val('a_name');
    const editingId = S.areaEditId;
    act(async () => {
      if (editingId) await rpc('svcUpdateArea', editingId, name);
      else await rpc('svcAddArea', name);
      S.areas = await rpc('svcListAreas');
      S.areaEditId = '';
      renderPage();
      flash('success', editingId ? 'Warehouse area updated.' : 'Warehouse area added.');
    }, editingId ? 'Updating...' : 'Saving...');
  },
  editArea(id) {
    S.areaEditId = id;
    renderPage();
    scrollPageToTop();
  },
  cancelAreaEdit() {
    S.areaEditId = '';
    renderPage();
  },
  filterAreas() { S.areaFilter = val('a_search'); renderAreaList(); },
  deleteArea(id) {
    act(async () => {
      await rpc('svcDeleteArea', id);
      S.areas = await rpc('svcListAreas');
      if (S.areaEditId === id) S.areaEditId = '';
      renderPage();
      flash('success', 'Warehouse area deleted.');
    }, 'Deleting...');
  },
  saveLocationType() {
    const name = val('lt_name');
    const editingId = S.locationTypeEditId;
    act(async () => {
      if (editingId) await rpc('svcUpdateLocationType', editingId, name);
      else await rpc('svcAddLocationType', name);
      S.locationTypes = await rpc('svcListLocationTypes');
      S.locationTypeEditId = '';
      renderPage();
      flash('success', editingId ? 'Location type updated.' : 'Location type added.');
    }, editingId ? 'Updating...' : 'Saving...');
  },
  editLocationType(id) {
    S.locationTypeEditId = id;
    renderPage();
    scrollPageToTop();
  },
  cancelLocationTypeEdit() {
    S.locationTypeEditId = '';
    renderPage();
  },
  filterLocationTypes() { S.locationTypeFilter = val('lt_search'); renderLocationTypeList(); },
  deleteLocationType(id) {
    act(async () => {
      await rpc('svcDeleteLocationType', id);
      S.locationTypes = await rpc('svcListLocationTypes');
      if (S.locationTypeEditId === id) S.locationTypeEditId = '';
      renderPage();
      flash('success', 'Location type deleted.');
    }, 'Deleting...');
  },
  saveLocation() {
    const location = { locationCode: val('loc_code'), locationType: val('loc_type'), area: val('loc_area') };
    const editingId = S.locationEditId;
    act(async () => {
      if (editingId) await rpc('svcUpdateLocation', editingId, location);
      else await rpc('svcAddLocation', location);
      S.locations = await rpc('svcListLocations');
      S.locationFilter = ''; S.locationPage = 0;
      S.locationEditId = '';
      S.locationImportResult = null;
      renderPage();
      flash('success', editingId ? 'Location updated.' : 'Location added.');
    }, editingId ? 'Updating location...' : 'Saving location...');
  },
  editLocation(id) {
    S.locationEditId = id;
    scrollPageToTop();
    renderPage();
  },
  cancelLocationEdit() {
    S.locationEditId = '';
    renderPage();
  },
  selectLocationFile() { $('locations_file').click(); },
  locationFileSelected() {
    const file = $('locations_file').files[0];
    S.locationFileName = file ? file.name : '';
    update();
  },
  locationTemplate() {
    act(async () => { flash('success', 'Template downloaded: ' + saveLocationTemplate()); }, 'Building template...');
  },
  selectProductivityFile() { $('productivity_file').click(); },
  productivityFileSelected() {
    const input = $('productivity_file');
    S.productivityFile = input && input.files ? input.files[0] || null : null;
    S.productivityFileName = S.productivityFile ? S.productivityFile.name : '';
    S.productivityResult = null;
    S.productivityImportSession = null;
    S.flash = null;
    update();
  },
  importProductivity() {
    if (S.productivityProgress) return;
    const file = S.productivityFile;
    if (!file) { flash('danger', 'Choose a productivity Excel or CSV file first.'); return; }
    S.flash = null;
    S.productivityResult = null;
    update();
    return runResumableImport({
      file,
      reader: readProductivityBatches,
      rpcName: 'svcImportProductivity',
      sessionKey: 'productivityImportSession',
      progressKey: 'productivityProgress',
      resultKey: 'productivityResult',
      phase: true
    }).catch(error => {
      S.productivityProgress = null;
      update();
      handleError(error);
    });
  },
  selectGrActivityFile() { $('gr_activity_file').click(); },
  grActivityFileSelected() {
    const input = $('gr_activity_file');
    S.grActivityFile = input && input.files ? input.files[0] || null : null;
    S.grActivityFileName = S.grActivityFile ? S.grActivityFile.name : '';
    S.grActivityResult = null; S.grActivityImportSession = null; S.flash = null; update();
  },
  importGrActivity() {
    if (S.grActivityProgress) return;
    const file = S.grActivityFile;
    if (!file) { flash('danger', 'Choose a GR Activity Excel or CSV file first.'); return; }
    S.grActivityResult = null; S.flash = null; update();
    return runResumableImport({
      file,
      reader: readGrActivityBatches,
      rpcName: 'svcImportGrActivity',
      sessionKey: 'grActivityImportSession',
      progressKey: 'grActivityProgress',
      resultKey: 'grActivityResult',
      phase: true
    }).catch(error => {
      S.grActivityProgress = null;
      update();
      handleError(error);
    });
  },
  searchGrActivity() {
    if (S.grActivitySearchLoading) return;
    S.grActivityQuery = val('gr_activity_search'); S.grActivitySearchResult = null; S.flash = null; update();
    loadGrActivitySearchPage(0);
  },
  grActivitySearchPage(page) {
    if (!Number.isSafeInteger(page) || page < 0 || S.grActivitySearchLoading) return;
    loadGrActivitySearchPage(page);
  },
  clearGrActivitySearch() {
    S.grActivityQuery = '';
    const today = dayKey(new Date()); S.grActivityFrom = today; S.grActivityTo = today;
    S.grActivitySearchResult = null; update();
  },
  grActivitySearchDateChanged(which, dateKey) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) S[which === 'from' ? 'grActivityFrom' : 'grActivityTo'] = dateKey;
    update();
  },
  grActivityQueryChanged(value) { S.grActivityQuery = value; update(); },
  productivitySearchChanged(value) {
    const requestId = ++productivitySuggestRequestId;
    S.productivityQuery = value;
    S.productivitySuggestions = [];
    S.productivitySuggestionStatus = '';
    if (S.productivitySuggestTimer) clearTimeout(S.productivitySuggestTimer);
    if (value.trim().length >= 2) {
      S.productivitySuggestTimer = setTimeout(async () => {
        S.productivitySuggestTimer = null;
        if (requestId !== productivitySuggestRequestId) return;
        const query = value.trim();
        S.productivitySuggestionStatus = 'loading';
        update();
        try {
          const suggestions = await rpc('svcSuggestProductivity', query);
          if (requestId !== productivitySuggestRequestId || S.productivityQuery.trim() !== query) return;
          S.productivitySuggestions = suggestions;
          S.productivitySuggestionStatus = suggestions.length ? 'ready' : 'empty';
        } catch {
          if (requestId !== productivitySuggestRequestId || S.productivityQuery.trim() !== query) return;
          S.productivitySuggestions = [];
          S.productivitySuggestionStatus = 'error';
        }
        update();
      }, 200);
    } else S.productivitySuggestTimer = null;
    update();
  },
  productivitySuggestionChosen(value) {
    productivitySuggestRequestId++;
    if (S.productivitySuggestTimer) clearTimeout(S.productivitySuggestTimer);
    S.productivitySuggestTimer = null;
    S.productivityQuery = value;
    S.productivitySuggestions = [];
    S.productivitySuggestionStatus = '';
    update();
  },
  productivitySearchDateChanged(which, dateKey) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) {
      S[which === 'from' ? 'productivityFrom' : 'productivityTo'] = dateKey;
    }
    update();
  },
  operatorProductivityDateChanged(which, dateKey) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) {
      S[which === 'from' ? 'operatorProductivityFrom' : 'operatorProductivityTo'] = dateKey;
    }
    update();
  },
  grOperatorProductivityDateChanged(which, dateKey) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) S[which === 'from' ? 'grOperatorProductivityFrom' : 'grOperatorProductivityTo'] = dateKey;
    update();
  },
  grOperatorProductivityQueryChanged(value) {
    S.grOperatorProductivityQuery = value;
    S.grOperatorProductivitySelectedEmployee = null; S.grOperatorProductivityData = null; S.grOperatorProductivitySuggestions = [];
    grOperatorAutocomplete.search(value);
  },
  grOperatorProductivitySuggestionChosen(employee) {
    grOperatorAutocomplete.cancel();
    if (S.grOperatorProductivitySuggestTimer) clearTimeout(S.grOperatorProductivitySuggestTimer);
    S.grOperatorProductivitySuggestTimer = null; S.grOperatorProductivitySelectedEmployee = employee;
    S.grOperatorProductivityQuery = employee.number; S.grOperatorProductivityData = null;
    S.grOperatorProductivitySuggestions = []; update();
  },
  loadGrActivityOperatorProductivity() {
    const selected = S.grOperatorProductivitySelectedEmployee;
    if (S.grOperatorProductivityLoading || !selected || !String(selected.shift || '').trim() || !/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.test(String(selected.shiftTime || '').trim())) return;
    grOperatorAutocomplete.cancel();
    S.grOperatorProductivityLoading = true; update();
    act(async () => {
      try {
        S.grOperatorProductivityData = await rpc('svcGrActivityOperatorProductivity', S.grOperatorProductivityFrom, S.grOperatorProductivityTo, selected.number);
      } finally { S.grOperatorProductivityLoading = false; update(); }
    }, 'Loading GR Activity productivity report...');
  },
  exportGrActivityOperatorProductivityExcel() {
    if (!S.grOperatorProductivityData || !S.grOperatorProductivitySelectedEmployee) return;
    act(async () => { excelSaved(exportOperatorProductivityToExcel(S.grOperatorProductivityData,S.grOperatorProductivitySelectedEmployee,S.grOperatorProductivityFrom,S.grOperatorProductivityTo,true)); }, 'Building Excel file...');
  },
  operatorProductivityQueryChanged(value) {
    S.operatorProductivityQuery = value;
    S.operatorProductivitySelectedEmployee = null;
    S.operatorProductivityData = null;
    S.operatorProductivitySuggestions = [];
    operatorAutocomplete.search(value);
  },
  operatorProductivitySuggestionChosen(employee) {
    operatorAutocomplete.cancel();
    if (S.operatorProductivitySuggestTimer) clearTimeout(S.operatorProductivitySuggestTimer);
    S.operatorProductivitySuggestTimer = null;
    S.operatorProductivitySelectedEmployee = employee;
    S.operatorProductivityQuery = employee.number;
    S.operatorProductivityData = null;
    S.operatorProductivitySuggestions = [];
    update();
  },
  loadOperatorProductivity() {
    const selected = S.operatorProductivitySelectedEmployee;
    if (S.operatorProductivityLoading || !selected || !String(selected.shift || '').trim() || !/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.test(String(selected.shiftTime || '').trim())) return;
    operatorAutocomplete.cancel();
    if (S.operatorProductivitySuggestTimer) clearTimeout(S.operatorProductivitySuggestTimer);
    S.operatorProductivitySuggestTimer = null;
    S.operatorProductivityQuery = S.operatorProductivitySelectedEmployee.number;
    S.operatorProductivitySuggestions = [];
    S.operatorProductivityLoading = true;
    update();
    act(async () => {
      try {
        S.operatorProductivityData = await rpc('svcOperatorProductivity', S.operatorProductivityFrom, S.operatorProductivityTo, S.operatorProductivitySelectedEmployee.number);
      } finally {
        S.operatorProductivityLoading = false;
        update();
      }
    }, 'Loading operator productivity report...');
  },
  exportOperatorProductivityExcel() {
    if (!S.operatorProductivityData || !S.operatorProductivitySelectedEmployee) return;
    act(async () => {
      excelSaved(exportOperatorProductivityToExcel(
        S.operatorProductivityData,
        S.operatorProductivitySelectedEmployee,
        S.operatorProductivityFrom,
        S.operatorProductivityTo
      ));
    }, 'Building Excel file...');
  },
  searchProductivity() {
    if (S.productivitySearchLoading) return;
    S.productivityQuery = val('productivity_search');
    if (S.productivitySuggestTimer) clearTimeout(S.productivitySuggestTimer);
    S.productivitySuggestTimer = null;
    productivitySuggestRequestId++;
    S.productivitySuggestions = [];
    S.productivitySuggestionStatus = '';
    S.productivitySearchResult = null;
    S.flash = null;
    update();
    loadProductivitySearchPage(0);
  },
  productivitySearchPage(page) {
    if (!Number.isSafeInteger(page) || page < 0 || S.productivitySearchLoading) return;
    loadProductivitySearchPage(page);
  },
  clearProductivitySearch() {
    if (S.productivitySuggestTimer) clearTimeout(S.productivitySuggestTimer);
    S.productivitySuggestTimer = null;
    productivitySuggestRequestId++;
    S.productivityQuery = '';
    const today = dayKey(new Date());
    S.productivityFrom = today;
    S.productivityTo = today;
    S.productivitySearchResult = null;
    S.productivitySuggestions = [];
    S.productivitySuggestionStatus = '';
    update();
  },
  importLocations() {
    const input = $('locations_file'), file = input && input.files && input.files[0];
    if (!file) { flash('danger', 'Choose an Excel or CSV file first.'); return; }
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) { flash('danger', 'Choose an .xlsx, .xls, or .csv file.'); return; }
    act(async () => {
      const items = await readLocationSheet(file);
      S.locationImportResult = await rpc('svcImportLocations', items);
      S.locations = await rpc('svcListLocations');
      S.locationFilter = '';
      renderPage();
      flash(S.locationImportResult.errorCount ? 'warning' : 'success',
        S.locationImportResult.created + ' location(s) imported.' +
        (S.locationImportResult.errorCount ? ' ' + S.locationImportResult.errorCount + ' row(s) need attention below.' : ''));
    }, 'Importing locations...');
  },
  filterLocations() { S.locationFilter = val('loc_search'); S.locationPage = 0; setHtml('locationList'); },
  locationPage(delta) { S.locationPage = Math.max(0, S.locationPage + delta); setHtml('locationList'); },
  idealTimeSearchChanged(value) {
    S.idealTimeSearch = value;
    S.productivityIdealPage = 0;
    update();
  },
  idealTimePage(delta) { S.productivityIdealPage = Math.max(0, S.productivityIdealPage + delta); renderPage(); },
  deleteLocation(id) {
    act(async () => {
      await rpc('svcDeleteLocation', id);
      if (S.locationEditId === id) S.locationEditId = '';
      S.locations = await rpc('svcListLocations');
      setHtml('locationList');
      flash('success', 'Location deleted.');
    }, 'Deleting location...');
  },
  filterAreas() { S.areaFilter = val('a_search'); renderAreaList(); },
  deleteArea(id) {
    act(async () => {
      await rpc('svcDeleteArea', id);
      S.areas = await rpc('svcListAreas');
      renderAreaList();
      flash('success', 'Warehouse area deleted.');
    }, 'Deleting...');
  },

  changePassword() {
    const current = val('p_cur'), next = val('p_new');
    if (next !== val('p_new2')) { flash('danger', 'New passwords do not match.'); return; }
    act(async () => {
      await rpc('svcChangePassword', current, next, S.token);
      $('p_cur').value = ''; $('p_new').value = ''; $('p_new2').value = '';
      flash('success', 'Password updated.');
    }, 'Updating password...');
  }
};

function masterAdd(addName, listName, stateKey, name, message) {
  act(async () => {
    await rpc(addName, name);
    S[stateKey] = await rpc(listName);
    render();
    flash('success', message);
  }, 'Saving...');
}

function masterDelete(deleteName, listName, stateKey, id, message) {
  act(async () => {
    await rpc(deleteName, id);
    S[stateKey] = await rpc(listName);
    render();
    flash('success', message);
  }, 'Deleting...');
}

if (typeof window !== 'undefined') window.UI = UI;
