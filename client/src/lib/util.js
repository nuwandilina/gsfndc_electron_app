/* Constants and helpers ported from hta-app/src/util.js and the UI-facing parts of services.js. */

export const ROLE = { NORMAL_USER: 'NORMAL_USER', TEAM_LEADER: 'TEAM_LEADER', MANAGER: 'MANAGER', SUPER_ADMIN: 'SUPER_ADMIN' };
export const ROLE_LABELS = { NORMAL_USER: 'Normal user', TEAM_LEADER: 'Team Leader', MANAGER: 'Manager', SUPER_ADMIN: 'Super Admin' };
export const ROLE_ORDER = ['NORMAL_USER', 'TEAM_LEADER', 'MANAGER', 'SUPER_ADMIN'];
export const INCIDENT_SEVERITIES = ['Low', 'Moderate', 'High', 'Critical'];
export const MAX_IMAGES = 5;
export const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const FTE_HOURS_PER_WEEK = 37.5;

export const EMPLOYEE_EXTRA_FIELDS = [
  { key: 'startDate', column: 'start_date', header: 'Start Date', kind: 'date' },
  { key: 'shift', column: 'shift', header: 'Shift', kind: 'shift' },
  { key: 'shiftTime', column: 'shift_time', header: 'Shift Time', kind: 'text', max: 20 },
  { key: 'employmentType', column: 'employment_type', header: 'Core/Agency', kind: 'type' },
  { key: 'finance', column: 'finance', header: 'Finance', kind: 'finance' },
  { key: 'skillTask', column: 'skill_task', header: 'Skill/Task', kind: 'skill' },
  { key: 'reportingLine', column: 'reporting_line', header: 'Reporting Line', kind: 'leader' },
  { key: 'reportingManager', column: 'reporting_manager', header: 'Reporting Manager', kind: 'manager' },
  { key: 'holidayEntitled', column: 'holiday_entitled', header: 'Entitle Holiday', alias: 'entitledholiday', kind: 'number' },
  { key: 'holidayTaken', column: 'holiday_taken', header: 'Holiday Taken', kind: 'number' },
  { key: 'holidayLeft', column: 'holiday_left', header: 'Holidays Left', kind: 'number' },
  { key: 'sick', column: 'sick_days', header: 'Sick', kind: 'number' },
  { key: 'awol', column: 'awol_days', header: 'AWOL', kind: 'number' },
  { key: 'authorised', column: 'authorised_days', header: 'Authorised', kind: 'number' }
];

export function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function pad(number, width) {
  let text = String(number);
  while (text.length < (width || 2)) text = '0' + text;
  return text;
}

export function trim(value) {
  return String(value === null || value === undefined ? '' : value).replace(/^\s+|\s+$/g, '');
}

export function parseLocalDateTime(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(text || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

export function parseDate(value) {
  if (!value) return null;
  const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? parseLocalDateTime(value) : new Date(value);
  return local && !isNaN(local.getTime()) ? local : null;
}

export function formatDateTime(value) {
  const date = parseDate(value);
  return date ? date.toLocaleString() : '';
}

export function formatDay(value) {
  const date = parseDate(value);
  return date ? date.toLocaleDateString() : '\u2014';
}

export function localDateTimeValue(date) {
  date = date || new Date();
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

export function monthKey(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1);
}

export function appError(message, code) {
  const error = new Error(message);
  error.appMessage = message;
  error.code = code || 400;
  return error;
}

export function errorText(error, fallback) {
  if (error && error.appMessage) return error.appMessage;
  return fallback || 'An unexpected error occurred.';
}

export function round2(value) { return Math.round(value * 100) / 100; }

export function isManagerAccount(account) { return account.role === ROLE.MANAGER || account.role === ROLE.SUPER_ADMIN; }

export function incidentIsReviewed(incident) {
  return !!(incident.reviewedAt || incident.reviewedBy || (incident.status && incident.status !== 'Pending review'));
}

export function canEditIncident(incident, account) {
  return incidentIsReviewed(incident) ? account.role === ROLE.SUPER_ADMIN : incident.reporterNumber === account.employeeNumber;
}

export function canDeleteIncident(incident, account) {
  return incidentIsReviewed(incident) ? isManagerAccount(account) : incident.reporterNumber === account.employeeNumber;
}

export function creatableRoles(account) {
  if (account.role === ROLE.SUPER_ADMIN) return ROLE_ORDER;
  if (account.role === ROLE.TEAM_LEADER) return [ROLE.NORMAL_USER];
  return [ROLE.NORMAL_USER, ROLE.TEAM_LEADER, ROLE.MANAGER];
}
