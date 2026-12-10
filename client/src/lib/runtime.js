/* Runtime: mutable state S (as in the HTA app), render/renderPage/section refresh, busy overlay, flash, API client. */
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { appError, errorText } from './util.js';
import { recoverApiConnection } from './api-recovery.js';

export const S = {
  account: null, token: null, page: 'dashboard', dash: 'employees', summary: null, workforce: [], workforceAtt: null,
  empSearch: '', empEdit: -1, areas: [], leaders: [], managers: [], incidents: [], incidentCategories: [], incidentCategoryEditId: '', employees: [], empTypes: [], shifts: [], finances: [], planningMetrics: [], planningMetricEditId: '', skills: [],
  attendance: [], attendanceAt: '', attendanceLeaderNumber: '', attendanceStatuses: [], attendanceStatusEdit: -1,
  attendanceDate: '', attendanceCoverage: [],
  open: {}, editing: null, pending: [], filterText: '', filterStatus: '', areaFilter: '', areaEditId: '', locationTypeFilter: '', locationTypeEditId: '', locationTypes: [], locations: [], locationFilter: '', locationPage: 0, locationEditId: '', locationFileName: '', locationImportResult: null,
  navOpen: {}, repEmployees: [], repSearch: '', repNumber: '', repFrom: '', repTo: '', repData: null,
   planningModelFrom: '', planningModelTo: '', planningModelLeaders: [], planningModelWindows: {}, planningModelData: null, planningModelManualValues: {}, planningModelLoading: false,
  drDate: '', drData: null, drQuery: '', drLeader: '', drStatus: '',
  exFrom: '', exTo: '', fteFrom: '', fteTo: '', fteData: null, exData: null, bfQuery: '', dashAttendance: null, dashAttendanceOpen: {},
  tlLeader: '', tlBudget: '', tlRevised: '', tlUpdatedAt: '', tlEditing: false, tlFormVersion: 0, tlList: [],
  operatorTargets: [], operatorTargetEditId: '', operatorTargetFormVersion: 0,
  productivityFile: null, productivityFileName: '', productivityProgress: null, productivityResult: null, productivityImportSession: null,
  productivityQuery: '', productivityFrom: '', productivityTo: '', productivitySearchResult: null, productivitySearchLoading: false,
  productivitySuggestionStatus: '',
  operatorSuggestionStatus: '', grOperatorSuggestionStatus: '',
  grActivityFile: null, grActivityFileName: '', grActivityProgress: null, grActivityResult: null, grActivityImportSession: null,
  grActivityQuery: '', grActivityFrom: '', grActivityTo: '', grActivitySearchResult: null, grActivitySearchLoading: false,
  operatorProductivityQuery: '', operatorProductivitySelectedEmployee: null, operatorProductivitySuggestions: [], operatorProductivitySuggestTimer: null, operatorProductivityFrom: '', operatorProductivityTo: '', operatorProductivityData: null, operatorProductivityLoading: false, operatorProductivityReturnTo: '',
  grOperatorProductivityQuery: '', grOperatorProductivitySelectedEmployee: null, grOperatorProductivitySuggestions: [], grOperatorProductivitySuggestTimer: null, grOperatorProductivityFrom: '', grOperatorProductivityTo: '', grOperatorProductivityData: null, grOperatorProductivityLoading: false,
  productivityDashboardFrom: '', productivityDashboardTo: '', productivityDashboardData: null, productivityDashboardLoading: false, productivityDashboardTab: 'overall', productivityIdealPage: 0, idealTimeSearch: '',
  movementProductivityDate: '', movementProductivityFilters: { teamLeader: '', shiftType: '', activityStatuses: [], startHour: 0, endHour: 23 }, movementProductivityData: null, movementProductivityLoading: false,
  grProcessingDate: '', grProcessingFilters: { teamLeader: '', shiftType: '', startHour: 0, endHour: 23 }, grProcessingData: null, grProcessingLoading: false,
  productivitySuggestions: [], productivitySuggestTimer: null,
  booted: false, flash: null, images: {}, confirmation: null, apiReconnecting: false
};

/* Remount keys: bumping a key replaces that part of the DOM, like innerHTML in the original UI. */
export const K = { app: 0, content: 0 };
export function key(section) { return section + ':' + (K[section] || 0); }

let version = 0;
const listeners = new Set();
/* Commits synchronously so code after render()/setHtml() sees the new DOM, as with innerHTML. */
function notify() { version++; flushSync(() => listeners.forEach(l => l())); }
export function useStore() {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => version);
}

/* Page rebuilds drop section-only content (loaded thumbnails, import result) and, on Report incident, pending photos. */
function resetPageState() { S.images = {}; S.importResult = null; if (S.page === 'report') S.pending = []; }
export function render() { S.flash = null; resetPageState(); K.app++; K.content++; notify(); }
export function renderPage() { resetPageState(); K.content++; notify(); }
export function setHtml(section) { K[section] = (K[section] || 0) + 1; notify(); }
export function update() { notify(); }
export function clearFlash() {
  if (!S.flash) return;
  S.flash = null;
  notify();
}

export function $(id) { return document.getElementById(id); }
export function val(id) { const el = $(id); return el ? el.value : ''; }

/* ---------- remembered sign-in ---------- */
const TOKEN_KEY = 'gsf_ndc_mis_token';
export function readToken() {
  try { return window.localStorage.getItem(TOKEN_KEY) || window.sessionStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
}
export function saveToken(token, remember) {
  clearToken();
  try { (remember ? window.localStorage : window.sessionStorage).setItem(TOKEN_KEY, token); } catch (e) { /* not stored */ }
}
export function clearToken() {
  try { window.localStorage.removeItem(TOKEN_KEY); window.sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* nothing stored */ }
}

/* ---------- API ---------- */
const NETWORK_ERROR_MESSAGE = 'The server could not be reached. Check your connection and try again.';
const API_IDLE_WARMUP_MS = 2 * 60 * 1000;
let lastApiSuccessAt = 0;
let apiWarmupPromise = null;
const RETRYABLE_RPC = new Set([
  'svcGetNewPlanningModel',
  'svcAccountForToken', 'requireAccount', 'svcTeamLeaders', 'svcManagers', 'svcEmployeeOverview',
  'svcEmployeeReport', 'svcDashboardSummary', 'svcAttendanceCoverage', 'svcWorkforceAttendance',
  'svcDailyAttendance', 'svcExtendedAttendance', 'svcFteReport', 'svcListAttendance',
  'svcListAttendanceStatuses', 'svcListIncidentCategories', 'svcGetTeamLeaderBudget', 'svcListTeamLeaderBudgets',
  'svcListAreas', 'svcListLocationTypes', 'svcListLocations', 'svcListEmploymentTypes', 'svcListFinance', 'svcListPlanningModelMetrics', 'svcListSkills', 'svcListShifts',
  'svcListIncidents', 'svcListEmployees', 'svcPlanningModel', 'svcSearchProductivity', 'svcSearchGrActivity', 'svcSuggestProductivity', 'svcSuggestOperatorProductivityEmployees', 'svcSuggestGrActivityEmployees', 'svcOperatorProductivity', 'svcGrActivityOperatorProductivity', 'svcProductivityDashboard', 'svcMovementProductivityReport'
]);
const IDEMPOTENT_IMPORT_RPC = new Set(['svcImportProductivity', 'svcImportGrActivity']);
const MUTATION_LABELS = {
  svcDeleteTeamLeaderBudget: 'team leader budget',
  svcDeleteIncident: 'incident and its attachments',
  svcDeleteEmployee: 'employee',
  svcDeleteAttendanceStatus: 'attendance status',
  svcDeleteSkill: 'Skill/Task entry',
  svcDeleteFinance: 'Finance entry',
  svcDeletePlanningModelMetric: 'Planning Model Metric',
  svcDeleteEmploymentType: 'Core/Agency entry',
  svcDeleteShift: 'shift',
  svcDeleteArea: 'warehouse area',
  svcDeleteLocationType: 'location type',
  svcDeleteLocation: 'location',
  svcUpdateIncident: 'incident',
  svcUpdateEmployee: 'employee details',
  svcUpdateAttendanceStatus: 'attendance status',
  svcUpdateArea: 'warehouse area',
  svcUpdateLocationType: 'location type',
  svcUpdateLocation: 'location'
};

let confirmationResolver = null;

function retryDelay(attempt) {
  return new Promise(resolve => window.setTimeout(resolve, 500 * (attempt + 1)));
}

async function warmApiConnectionAfterIdle(force = false) {
  if (apiWarmupPromise) return apiWarmupPromise;
  if (!force && (!S.token || !lastApiSuccessAt || Date.now() - lastApiSuccessAt < API_IDLE_WARMUP_MS)) return;
  if (!apiWarmupPromise) {
    S.apiReconnecting = true;
    apiWarmupPromise = (async () => {
      try {
        await recoverApiConnection({ token: S.token });
        lastApiSuccessAt = Date.now();
        if (isConnectionError()) S.flash = null;
      } catch {
        throw appError(NETWORK_ERROR_MESSAGE, 503);
      }
    })().finally(() => {
      apiWarmupPromise = null;
      S.apiReconnecting = false;
      notify();
    });
    notify();
  }
  await apiWarmupPromise;
}

export function isConnectionError() {
  return S.flash?.type === 'danger' && S.flash.text === NETWORK_ERROR_MESSAGE;
}

export async function reconnectApi() {
  await warmApiConnectionAfterIdle(true);
}

// Waking a tab checks connectivity only: keep page state, form drafts and session rules.
export async function resumeApiConnection() {
  try {
    await warmApiConnectionAfterIdle(isConnectionError());
  } catch (error) {
    if (S.account) handleError(error);
  }
}

function mutationConfirmation(name, args) {
  if (name.startsWith('svcDelete')) {
    const entity = MUTATION_LABELS[name] || 'record';
    let detail = '';
    if (name === 'svcDeleteEmployee') {
      const employee = S.employees.find(item => item.username === args[0]);
      if (employee) detail = ` ${employee.name} (${employee.employeeNumber})`;
    }
    return {
      title: detail ? `Delete${detail}?` : `Delete this ${entity}?`,
      description: `This ${entity} will be permanently deleted. This action cannot be undone.`,
      confirmLabel: 'Delete',
      destructive: true
    };
  }

  if (name.startsWith('svcUpdate')) {
    const entity = MUTATION_LABELS[name] || 'record';
    return {
      title: `Update ${entity}?`,
      description: 'Your changes will be saved.',
      confirmLabel: 'Update'
    };
  }

  if (name === 'svcReviewIncident') {
    return {
      title: 'Save incident review?',
      description: 'The incident review status and comment will be updated.',
      confirmLabel: 'Save'
    };
  }
  if (name === 'svcSaveAttendance') {
    const count = Array.isArray(args[0]) ? args[0].length : 0;
    return {
      title: 'Save attendance records?',
      description: `Attendance will be saved for ${count} employee${count === 1 ? '' : 's'}.`,
      confirmLabel: 'Save'
    };
  }
  if (name === 'svcSaveTeamLeaderBudget' && S.tlEditing) {
    return {
      title: 'Update team leader budget?',
      description: 'The saved budget values will be changed.',
      confirmLabel: 'Update'
    };
  }
  if (name === 'svcSaveOperatorTarget' && args[0]) {
    return {
      title: 'Update operator target?',
      description: 'The saved target values will be changed.',
      confirmLabel: 'Update'
    };
  }
  if (name === 'svcChangePassword') {
    return {
      title: 'Update your password?',
      description: 'Your new password will take effect immediately.',
      confirmLabel: 'Update'
    };
  }
  return null;
}

export function requestConfirmation(details) {
  if (confirmationResolver) return Promise.resolve(false);
  return new Promise(resolve => {
    confirmationResolver = resolve;
    S.confirmation = details;
    notify();
  });
}

export function resolveConfirmation(confirmed) {
  if (!confirmationResolver) return;
  const resolve = confirmationResolver;
  confirmationResolver = null;
  S.confirmation = null;
  notify();
  resolve(!!confirmed);
}

export async function rpc(name, ...args) {
  const confirmation = mutationConfirmation(name, args);
  if (confirmation && !(await requestConfirmation(confirmation))) {
    const error = new Error('The change was cancelled.');
    error.confirmationCancelled = true;
    throw error;
  }
  if (name !== 'svcAccountForToken') await warmApiConnectionAfterIdle();
  let response, body, attempt = 0;
  const retryImport = IDEMPOTENT_IMPORT_RPC.has(name) && typeof args[1] === 'string';
  const maxRetries = retryImport || RETRYABLE_RPC.has(name) ? 2 : 0;
  while (true) {
    try {
      response = await fetch('/api/rpc/' + encodeURIComponent(name), {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, S.token ? { Authorization: 'Bearer ' + S.token } : {}),
        body: JSON.stringify({ args })
      });
    } catch (networkError) {
      if (attempt < maxRetries) {
        await retryDelay(attempt);
        attempt++;
        continue;
      }
      throw appError(NETWORK_ERROR_MESSAGE, 503);
    }
    try { body = await response.json(); } catch (parseError) {
      if (attempt < maxRetries) {
        await retryDelay(attempt);
        attempt++;
        continue;
      }
      throw appError(NETWORK_ERROR_MESSAGE, 503);
    }
    if (response.status >= 500 && attempt < maxRetries) {
      await retryDelay(attempt);
      attempt++;
      continue;
    }
    break;
  }
  lastApiSuccessAt = Date.now();
  if (!response.ok) throw appError((body && body.error) || 'An unexpected error occurred.', response.status);
  if (S.flash && S.flash.type === 'danger' && S.flash.text === NETWORK_ERROR_MESSAGE) {
    S.flash = null;
    notify();
  }
  return body ? body.result : null;
}

/* ---------- feedback ---------- */
let flashSeq = 0;
export function flash(type, text) {
  S.flash = { type, text, n: ++flashSeq };
  notify();
  window.scrollTo(0, 0);
}

let onUnauthorized = null;
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

export function handleError(error) {
  if (error && error.code === 401 && S.account) {
    if (onUnauthorized) onUnauthorized();
    render();
    flash('danger', errorText(error));
    return;
  }
  if (!(error && error.appMessage)) console.error(error);
  flash('danger', errorText(error, 'Something went wrong: ' + ((error && (error.message || error.description)) || error)));
}

export function busyDone() {
  const overlay = $('busy');
  if (!busyCount && overlay) overlay.className = 'busy';
}

/* Runs an action with the warehouse loading animation shown; the message is announced to screen readers only. */
let busyCount = 0;
export async function act(fn, message) {
  const overlay = $('busy');
  if (overlay) { overlay.setAttribute('aria-label', message || 'Working...'); overlay.className = 'busy on'; }
  busyCount++;
  await new Promise(resolve => window.setTimeout(resolve, 40));
  try { await fn(); } catch (error) {
    if (!error?.confirmationCancelled) handleError(error);
  } finally {
    busyCount--;
    if (!busyCount && overlay) overlay.className = 'busy';
  }
}
