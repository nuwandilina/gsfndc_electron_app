/* Excel workbooks (ported from the HTA xlsx.js: same sheets, columns and styles); files are downloaded by the browser. */
import tabularjs from 'tabularjs';
import { ROLE, ROLE_LABELS, ROLE_ORDER, EMPLOYEE_EXTRA_FIELDS, pad, trim, formatDateTime, appError, incidentIsReviewed } from './util.js';

function utf8Bytes(text) { return Array.from(new TextEncoder().encode(String(text))); }
function indexOf(list, item) { return list.indexOf(item); }
var CRC_TABLE = null;

function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[n] = c >>> 0;
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function le16(value) { return [value & 0xFF, (value >>> 8) & 0xFF]; }
function le32(value) { return [value & 0xFF, (value >>> 8) & 0xFF, (value >>> 16) & 0xFF, (value >>> 24) & 0xFF]; }

function zipStore(entries) {
  var out = [], central = [], offset = 0, i, j;
  function push(target, bytes) { for (var p = 0; p < bytes.length; p++) target.push(bytes[p]); }
  for (i = 0; i < entries.length; i++) {
    var name = utf8Bytes(entries[i].name);
    var data = utf8Bytes(entries[i].content);
    var crc = crc32(data);
    var local = [].concat(le32(0x04034B50), le16(20), le16(0x0800), le16(0), le16(0), le16(0x21), le32(crc), le32(data.length), le32(data.length), le16(name.length), le16(0));
    push(out, local); push(out, name); push(out, data);
    var header = [].concat(le32(0x02014B50), le16(20), le16(20), le16(0x0800), le16(0), le16(0), le16(0x21), le32(crc), le32(data.length), le32(data.length),
      le16(name.length), le16(0), le16(0), le16(0), le16(0), le32(0), le32(offset));
    push(central, header); push(central, name);
    offset += local.length + name.length + data.length;
  }
  push(out, central);
  push(out, [].concat(le32(0x06054B50), le16(0), le16(0), le16(entries.length), le16(entries.length), le32(central.length), le32(offset), le16(0)));
  return out;
}

function xmlEscape(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function columnName(number) {
  var name = '';
  while (number > 0) {
    var remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function worksheetXml(rows, widths, headerRows, filter) {
  var columns = '', sheetRows = '', maxColumns = 1, r, c;
  for (c = 0; c < widths.length; c++) columns += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + widths[c] + '" customWidth="1"/>';
  for (r = 0; r < rows.length; r++) {
    var cells = '';
    if (rows[r].length > maxColumns) maxColumns = rows[r].length;
    for (c = 0; c < rows[r].length; c++) {
      var value = rows[r][c];
      var reference = columnName(c + 1) + (r + 1);
      var style = indexOf(headerRows, r) >= 0 ? ' s="1"' : '';
      if (typeof value === 'number' && isFinite(value)) cells += '<c r="' + reference + '"' + style + '><v>' + value + '</v></c>';
      else cells += '<c r="' + reference + '" t="inlineStr"' + style + '><is><t xml:space="preserve">' + xmlEscape(value) + '</t></is></c>';
    }
    sheetRows += '<row r="' + (r + 1) + '">' + cells + '</row>';
  }
  var autoFilter = filter ? '<autoFilter ref="A1:' + columnName(maxColumns) + Math.max(rows.length, 1) + '"/>' : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + columns + '</cols><sheetData>' + sheetRows + '</sheetData>' + autoFilter + '</worksheet>';
}

function buildIncidentWorkbook(incidents, roleLabel) {
  var reviewedCount = 0, high = 0, i;
  for (i = 0; i < incidents.length; i++) {
    if (incidentIsReviewed(incidents[i])) reviewedCount++;
    if (incidents[i].severity === 'High' || incidents[i].severity === 'Critical') high++;
  }
  var overview = [
    ['Warehouse Incident Overview'], ['Generated', new Date().toLocaleString()], ['Data scope', roleLabel], [],
    ['Metric', 'Count'], ['Total incidents', incidents.length], ['Pending review', incidents.length - reviewedCount],
    ['Reviewed', reviewedCount], ['High or critical severity', high]
  ];
  var rows = [['Incident ID', 'Title', 'Category', 'Location', 'Severity', 'Review status', 'Occurred at', 'Reported at', 'Reported by',
    'Reviewed by', 'Reviewed at', 'Reviewer comment', 'Description', 'Attachment count', 'Attachment names']];
  for (i = 0; i < incidents.length; i++) {
    var n = incidents[i], names = [];
    for (var k = 0; k < n.images.length; k++) names.push(n.images[k].name);
    rows.push([n.id, n.title, n.type, n.location, n.severity, incidentIsReviewed(n) ? 'Reviewed' : 'Pending review',
      formatDateTime(n.occurredAt), formatDateTime(n.createdAt), n.reporterName, n.reviewedBy, formatDateTime(n.reviewedAt),
      n.reviewComment, n.description, n.images.length, names.join(', ')]);
  }
  return buildWorkbook([
    { name: 'Overview', xml: worksheetXml(overview, [32, 24], [0, 4], false) },
    { name: 'Incidents', xml: worksheetXml(rows, [24, 30, 22, 22, 14, 18, 22, 22, 24, 24, 22, 36, 60, 18, 40], [0], true) }
  ]);
}

/* Packages worksheets ([{ name, xml }]) into an .xlsx byte array. Style 1 = white bold on green (header rows). */
function buildWorkbook(sheets) {
  var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var overrides = '', sheetList = '', rels = '', entries = [], i;
  for (i = 0; i < sheets.length; i++) {
    overrides += '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    sheetList += '<sheet name="' + xmlEscape(sheets[i].name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
    rels += '<Relationship Id="rId' + (i + 1) + '" Type="' + relNs + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
  }
  entries.push(
    { name: '[Content_Types].xml', content: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + overrides + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', content: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + relNs + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', content: head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + relNs + '"><sheets>' + sheetList + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', content: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + relNs + '/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', content: head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF315545"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>' }
  );
  for (i = 0; i < sheets.length; i++) entries.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', content: sheets[i].xml });
  return zipStore(entries);
}

/* Daily attendance workbook: Summary (team leader x status matrix), Records, and Not recorded sheets. */
function buildAttendanceWorkbook(data) {
  var used = [], seen = {}, desc = {}, i, j;
  for (i = 0; i < data.statuses.length; i++) desc[data.statuses[i].code] = data.statuses[i].description;
  for (i = 0; i < data.records.length; i++) {
    var s = data.records[i].status;
    if (!seen[s]) { seen[s] = true; used.push(s); }
  }
  used.sort(function (a, b) { return a === 'P' ? -1 : b === 'P' ? 1 : a < b ? -1 : a > b ? 1 : 0; });
  var leaders = [], byLeader = {};
  for (i = 0; i < data.records.length; i++) {
    var r = data.records[i];
    if (!byLeader[r.leaderNumber]) { byLeader[r.leaderNumber] = { name: r.leaderName || 'Unassigned', number: r.leaderNumber, counts: {}, total: 0 }; leaders.push(byLeader[r.leaderNumber]); }
    byLeader[r.leaderNumber].counts[r.status] = (byLeader[r.leaderNumber].counts[r.status] || 0) + 1;
    byLeader[r.leaderNumber].total++;
  }
  leaders.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  var present = 0;
  for (i = 0; i < data.records.length; i++) if (data.records[i].status === 'P') present++;
  var summary = [['Daily Attendance Report'], ['Attendance date', data.date], ['Generated', new Date().toLocaleString()],
    ['Records', data.records.length], ['Present (P)', present], ['Not recorded', data.notRecorded.length], []];
  var headerRow = summary.length, header = ['Team leader', 'Leader number'], totals = ['Total', ''], grand = 0;
  for (i = 0; i < used.length; i++) header.push(used[i]);
  header.push('Total');
  summary.push(header);
  for (i = 0; i < leaders.length; i++) {
    var row = [leaders[i].name, leaders[i].number];
    for (j = 0; j < used.length; j++) row.push(leaders[i].counts[used[j]] || 0);
    row.push(leaders[i].total);
    summary.push(row);
  }
  for (j = 0; j < used.length; j++) {
    var t = 0;
    for (i = 0; i < leaders.length; i++) t += leaders[i].counts[used[j]] || 0;
    totals.push(t);
    grand += t;
  }
  totals.push(grand);
  summary.push(totals, []);
  var legendRow = summary.length;
  summary.push(['Status code', 'Description']);
  for (i = 0; i < used.length; i++) summary.push([used[i], desc[used[i]] || '']);
  var widths = [28, 16];
  for (i = 0; i < used.length; i++) widths.push(9);
  widths.push(10);

  var records = [['Employee number', 'Employee name', 'Team leader', 'Leader number', 'Status', 'Status description', 'Date', 'Time', 'Shift', 'Employment type', 'Finance', 'Skill/Task', 'Created by']];
  for (i = 0; i < data.records.length; i++) {
    var x = data.records[i];
    records.push([x.employeeNumber, x.name, x.leaderName, x.leaderNumber, x.status, desc[x.status] || '', x.date, x.time, x.shift, x.employmentType, x.finance, x.skillTask, x.createdBy]);
  }
  var missing = [['Employee number', 'Employee name', 'Team leader', 'Leader number', 'Shift']];
  for (i = 0; i < data.notRecorded.length; i++) {
    var m = data.notRecorded[i];
    missing.push([m.employeeNumber, m.name, m.leaderName, m.leaderNumber, m.shift]);
  }
  return buildWorkbook([
    { name: 'Summary', xml: worksheetXml(summary, widths, [headerRow, legendRow], false) },
    { name: 'Records', xml: worksheetXml(records, [16, 30, 22, 14, 9, 24, 12, 8, 18, 16, 18, 22, 12], [0], true) },
    { name: 'Not recorded', xml: worksheetXml(missing, [16, 30, 22, 14, 18], [0], true) }
  ]);
}

/* Saves the daily attendance workbook to the Desktop (or temp), opens it, and returns the path. */
function buildBradfordWorkbook(data, employees) {
  var rows = [['Employee number', 'Employee name', 'Team leader', 'Manager', 'Spells (S)', 'Days absent (D)', 'Sick days', 'Absent days', 'Bradford calculation', 'Bradford score', 'Warning band', 'Spell dates']], i;
  var band = function (score) {
    if (score >= 650) return 'Final review (650+)';
    if (score >= 400) return 'Stage 2 warning (400-649)';
    if (score >= 125) return 'Stage 1 warning (125-399)';
    if (score >= 50) return 'Monitor (50-124)';
    return score ? 'Low (1-49)' : 'No absence (0)';
  };
  for (i = 0; i < employees.length; i++) {
    var e = employees[i], b = e.bradford, spells = [];
    for (var j = 0; j < b.list.length; j++) spells.push(b.list[j].from + (b.list[j].to !== b.list[j].from ? ' to ' + b.list[j].to : '') + ' (' + b.list[j].days + ' day(s))');
    rows.push([e.employeeNumber, e.name, e.leaderName, e.managerName, b.spells, b.days, b.sick, b.absent, b.spells + '^2 x ' + b.days, b.score, band(b.score), spells.join('; ')]);
  }
  return buildWorkbook([{ name: 'Bradford Factor', xml: worksheetXml(rows, [18, 30, 26, 26, 12, 16, 12, 12, 24, 16, 28, 60], [0], true) }]);
}
var EMPLOYEE_ID_COLUMNS = [
  { key: 'employeeNumber', header: 'Emp ID', required: true, alias: 'employeenumber' },
  { key: 'employeeName', header: 'Emp Name', required: true, alias: 'employeename' }
];
var EMPLOYEE_OPTIONAL_COLUMNS = [
  { key: 'telephone', header: 'Telephone' },
  { key: 'contactEmail', header: 'Email' },
  { key: 'role', header: 'Role' },
  { key: 'password', header: 'Password' }
];
/* Column order of the upload sheet; the extra fields come first, then Emp ID / Emp Name, then optional account columns. */
var EMPLOYEE_SHEET_ORDER = ['holidayTaken', 'sick', 'awol', 'authorised', 'holidayEntitled', 'holidayLeft', 'startDate', 'shift', 'shiftTime', 'employmentType', 'finance', 'skillTask', 'reportingLine', 'reportingManager'];

function employeeColumns() {
  var cols = [], i, k;
  for (k = 0; k < EMPLOYEE_SHEET_ORDER.length; k++) {
    for (i = 0; i < EMPLOYEE_EXTRA_FIELDS.length; i++) {
      if (EMPLOYEE_EXTRA_FIELDS[i].key === EMPLOYEE_SHEET_ORDER[k]) cols.push({ key: EMPLOYEE_EXTRA_FIELDS[i].key, header: EMPLOYEE_EXTRA_FIELDS[i].header, alias: EMPLOYEE_EXTRA_FIELDS[i].alias });
    }
  }
  return cols.concat(EMPLOYEE_ID_COLUMNS, EMPLOYEE_OPTIONAL_COLUMNS);
}
export function employeeHeaders() {
  var cols = employeeColumns(), names = [];
  for (var i = 0; i < cols.length; i++) names.push(cols[i].header);
  return names;
}

function headerKey(text) { return String(text).toLowerCase().replace(/[^a-z]/g, ''); }

function buildEmployeeTemplate() {
  var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var rows = [employeeHeaders(), [5, 1, 0, 2, 28, 23, '01/03/2026', 'Day', '06:00-14:00', 'Core', 'F1', 'Picker', 'T1001', '', 'E1001', 'Jane Smith', '0123456789', 'jane.smith@example.com', ROLE_LABELS.NORMAL_USER, '']];
  return zipStore([
    { name: '[Content_Types].xml', content: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', content: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + relNs + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', content: head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + relNs + '"><sheets><sheet name="Employees" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', content: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + relNs + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + relNs + '/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', content: head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF315545"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>' },
    { name: 'xl/worksheets/sheet1.xml', content: worksheetXml(rows, [16, 8, 8, 12, 16, 16, 12, 14, 14, 14, 16, 16, 16, 12, 24, 16, 30, 16, 16], [0], false) }
  ]);
}
function normalizeRoleCell(text) {
  var key = trim(text).toLowerCase().replace(/[\s_-]+/g, '');
  if (!key) return ROLE.NORMAL_USER;
  for (var i = 0; i < ROLE_ORDER.length; i++) {
    if (key === ROLE_ORDER[i].toLowerCase().replace(/_/g, '') || key === ROLE_LABELS[ROLE_ORDER[i]].toLowerCase().replace(/\s+/g, '')) return ROLE_ORDER[i];
  }
  return key.toUpperCase();
}


function download(bytes, fileName) {
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = fileName;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  return fileName;
}

/* The export functions download the workbook and return its file name. */
export function exportIncidentsToExcel(incidents, roleLabel) {
  var stamp = new Date();
  var base = 'warehouse-incidents-' + stamp.getFullYear() + '-' + pad(stamp.getMonth() + 1) + '-' + pad(stamp.getDate()) + '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds());
  return download(buildIncidentWorkbook(incidents, roleLabel), base + '.xlsx');
}

export function exportAttendanceToExcel(data) {
  var stamp = new Date();
  return download(buildAttendanceWorkbook(data), 'attendance-' + data.date + '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '.xlsx');
}

export function exportBradfordToExcel(data, employees) {
  var stamp = new Date();
  return download(buildBradfordWorkbook(data, employees), 'bradford-factor-' + data.from + '-to-' + data.to + '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '.xlsx');
}

function productivityDuration(seconds) {
  var total = Math.max(0, Math.round(Number(seconds) || 0));
  var hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), remainder = total % 60;
  return hours ? hours + 'h ' + minutes + 'm ' + remainder + 's' : minutes ? minutes + 'm ' + remainder + 's' : remainder + 's';
}

function productivityDateTime(value) {
  var match = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2})/.exec(String(value || ''));
  return match ? match[1] + ' ' + match[2].padStart(5, '0') : value || '';
}

export function exportOperatorProductivityToExcel(data, employee, from, to, grActivity = false) {
  var sheets = [];
  var identity = [employee.number, employee.name].filter(Boolean).join(' — ');
  var metadata = [
    ['Employee', identity],
    ['Shift', employee.shift || ''],
    ['Shift Time', employee.shiftTime || ''],
    ['From', from || 'All dates'],
    ['To', to || 'All dates'],
    []
  ];
  var order = ['Put Away', 'SHU Consolidation', 'Transfer', 'Replenishment'];
  var hourlyTypes = [...new Set((data.hourlyCounts || []).map(row => row.movement_type))]
    .sort((a, b) => (order.indexOf(a) < 0 ? order.length : order.indexOf(a)) -
      (order.indexOf(b) < 0 ? order.length : order.indexOf(b)) || a.localeCompare(b));
  var hourlyByType = new Map((data.hourlyCounts || []).map(row => [row.movement_type, row.hours]));
  var activeHours = Array.from({ length: 24 }, (_, hour) => hour).filter(hour =>
    hourlyTypes.some(type => (hourlyByType.get(type)?.[hour] || 0) > 0));
  var shiftMatch = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.exec(String(employee.shiftTime || '').trim());
  var shiftHours = null;
  if (shiftMatch) {
    var shiftStart = Number(shiftMatch[1]) * 60 + Number(shiftMatch[2]);
    var shiftEnd = Number(shiftMatch[3]) * 60 + Number(shiftMatch[4]);
    if (shiftStart === shiftEnd) shiftHours = Array.from({ length: 24 }, function (_, hour) { return hour; });
    else {
      shiftHours = [];
      var shiftDuration = (shiftEnd - shiftStart + 1440) % 1440, seenShiftHours = new Set();
      for (var shiftMinute = 0; shiftMinute < shiftDuration; shiftMinute++) {
        var shiftHour = Math.floor((shiftStart + shiftMinute) / 60) % 24;
        if (!seenShiftHours.has(shiftHour)) { seenShiftHours.add(shiftHour); shiftHours.push(shiftHour); }
      }
    }
  }
  var hourlyRows = metadata.concat([['Hour'].concat(hourlyTypes, ['Total'])]);
  if (activeHours.length) {
    var exportHours = shiftHours || Array.from({ length: activeHours[activeHours.length - 1] - activeHours[0] + 1 }, function (_, offset) { return activeHours[0] + offset; });
    for (var hourIndex = 0; hourIndex < exportHours.length; hourIndex++) {
      var hour = exportHours[hourIndex];
      var hourTotal = hourlyTypes.reduce((sum, type) => sum + (hourlyByType.get(type)?.[hour] || 0), 0);
      hourlyRows.push([pad(hour) + ':00 - ' + pad((hour + 1) % 24) + ':00']
        .concat(hourlyTypes.map(type => hourlyByType.get(type)?.[hour] || 0), [hourTotal]));
    }
    hourlyRows.push(['Total'].concat(hourlyTypes.map(type =>
      (hourlyByType.get(type) || []).reduce((sum, count) => sum + (count || 0), 0)),
    [hourlyTypes.reduce((sum, type) => sum + (hourlyByType.get(type) || []).reduce((total, count) => total + (count || 0), 0), 0)]));
  }
  sheets.push({ name: 'Hourly Movement Count', xml: worksheetXml(hourlyRows, [], [], false) });

  var durationRows = metadata.concat([['Movement Type', 'Movements', 'Average Seconds', 'Average Duration']]);
  for (var duration of data.movementDurations || []) {
    durationRows.push([duration.movement_type, duration.count, duration.average_seconds, productivityDuration(duration.average_seconds)]);
  }
  durationRows.push(['Total', (data.movementDurations || []).reduce((total, duration) => total + (Number(duration.count) || 0), 0), '', '']);
  sheets.push({ name: 'Average Movement Duration', xml: worksheetXml(durationRows, [], [], false) });

  var targetRows = metadata.concat([['Hour', 'From → To location type', 'Proposed target', 'Achieved target']]);
  for (var targetIndex = 0; targetIndex < (data.operatorTargetHourlyRows || []).length; targetIndex++) {
    var target = data.operatorTargetHourlyRows[targetIndex];
    targetRows.push([
      targetIndex > 0 && data.operatorTargetHourlyRows[targetIndex - 1].hour === target.hour
        ? ''
        : pad(target.hour) + ':00 - ' + pad((target.hour + 1) % 24) + ':00',
      target.fromLocationType + ' → ' + target.toLocationType,
      target.proposedTarget,
      target.achievedTarget
    ]);
  }
  if (!grActivity) sheets.push({ name: 'Operator Target by Hour', xml: worksheetXml(targetRows, [], [], false) });

  var detailRows = metadata.concat([['Hour', 'Scanner Ideal Between Start', 'Scanner Ideal Between End', 'Time', 'Seconds']]);
  for (var detail of data.betweenMovementDetails || []) {
    if (Number(detail.gap_seconds) < 300) continue;
    var timeMatch = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}):/.exec(String(detail.completed_at || ''));
    var hourLabel = timeMatch ? pad(Number(timeMatch[2])) + ':00 - ' + pad((Number(timeMatch[2]) + 1) % 24) + ':00' : '';
    detailRows.push([hourLabel, productivityDateTime(detail.completed_at), productivityDateTime(detail.next_at), productivityDuration(detail.gap_seconds), detail.gap_seconds]);
  }
  sheets.push({ name: 'Ideal Time Between', xml: worksheetXml(detailRows, [], [], false) });

  var locationTypeCounts = new Map();
  for (var locationDetail of data.movementCountDetails || []) {
    var fromType = locationDetail.from_location_type || 'Unknown';
    var toType = locationDetail.to_location_type || 'Unknown';
    var locationKey = fromType + '\u0000' + toType;
    locationTypeCounts.set(locationKey, (locationTypeCounts.get(locationKey) || 0) + 1);
  }
  var locationTypeRows = metadata.concat([['From Location Type', 'To Location Type', 'Movement Count']]);
  for (var [locationKey, movementCount] of [...locationTypeCounts].sort((a, b) => a[0].localeCompare(b[0]))) {
    var [fromLocationType, toLocationType] = locationKey.split('\u0000');
    locationTypeRows.push([fromLocationType, toLocationType, movementCount]);
  }
  locationTypeRows.push(['Total', '', [...locationTypeCounts.values()].reduce((total, count) => total + count, 0)]);
  if (grActivity) {
    var bayRows = metadata.concat([['Bay', 'GR Receivings']]);
    for (var bay of data.bayCounts || []) bayRows.push([bay.bay, bay.count]);
    bayRows.push(['Total', (data.bayCounts || []).reduce((total, bay) => total + (Number(bay.count) || 0), 0)]);
    sheets.push({ name: 'Bay Receivings', xml: worksheetXml(bayRows, [], [], false) });
  } else sheets.push({ name: 'Location Type Movement Count', xml: worksheetXml(locationTypeRows, [], [], false) });

  var stamp = new Date(), clean = value => String(value || '').replace(/[^\w-]+/g, '-');
  var fileName = (grActivity ? 'operator-productivity-gr-activity-' : 'operator-productivity-') + clean(employee.number) + '-' + clean(from || 'all') + '-to-' + clean(to || 'all') +
    '-' + stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) + '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '.xlsx';
  return download(buildWorkbook(sheets), fileName);
}

export function saveEmployeeTemplate() {
  return download(buildEmployeeTemplate(), 'employee-import-template.xlsx');
}

export const LOCATION_HEADERS = ['Location Code', 'Location Type', 'Area'];

function firstWorksheet(workbook, excludeFilterDatabase = true) {
  return workbook.worksheets.filter(sheet => !excludeFilterDatabase || !(sheet.worksheetName || '').includes('FilterDatabase'))[0];
}

async function readSpreadsheetWorkbook(file, label) {
  try {
    const extension = /\.([^.]+)$/.exec(file.name || '')?.[1]?.toLowerCase();
    const bytes = await file.arrayBuffer();
    return await tabularjs(bytes, extension ? { extension } : {});
  } catch (error) {
    throw appError('Could not open the ' + label + ' file. ' + (error && error.message ? error.message : ''));
  }
}

function spreadsheetCellFormat(sheet, row, column) {
  return sheet.cells && sheet.cells[columnName(column + 1) + (row + 1)]
    ? sheet.cells[columnName(column + 1) + (row + 1)].format
    : '';
}

function cleanNumberFormat(format) {
  return String(format || 'General').split(';')[0]
    .replace(/\[[^\]]*\]/g, '')
    .replace(/"([^"]*)"/g, '$1')
    .replace(/\\(.)/g, '$1');
}

function isDateNumberFormat(format) {
  return /[dmyhs]/i.test(cleanNumberFormat(format));
}

function excelSerialDate(value) {
  if (value instanceof Date) return value;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000));
}

function formatExcelDate(value, format) {
  const date = excelSerialDate(value);
  if (!date || Number.isNaN(date.getTime())) return '';
  const sourceFormat = cleanNumberFormat(format);
  const hasAmPm = /a\/p|am\/pm/i.test(sourceFormat);
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  let timeContext = false;
  return sourceFormat.replace(/AM\/PM|A\/P|yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s/gi, token => {
    const lower = token.toLowerCase();
    const hour = date.getUTCHours();
    if (lower === 'am/pm' || lower === 'a/p') return hour < 12 ? 'AM' : 'PM';
    if (lower === 'yyyy') return String(date.getUTCFullYear());
    if (lower === 'yy') return String(date.getUTCFullYear()).slice(-2);
    if (lower === 'dddd') return dayNames[date.getUTCDay()];
    if (lower === 'ddd') return dayNames[date.getUTCDay()].slice(0, 3);
    if (lower === 'mmmm') return monthNames[date.getUTCMonth()];
    if (lower === 'mmm') return monthNames[date.getUTCMonth()].slice(0, 3);
    if (lower === 'd' || lower === 'dd') {
      const day = date.getUTCDate();
      return lower === 'dd' ? pad(day) : String(day);
    }
    if (lower === 'h' || lower === 'hh') {
      timeContext = true;
      const displayHour = hasAmPm ? (hour % 12 || 12) : hour;
      return lower === 'hh' ? pad(displayHour) : String(displayHour);
    }
    if (lower === 's' || lower === 'ss') {
      timeContext = true;
      return lower === 'ss' ? pad(date.getUTCSeconds()) : String(date.getUTCSeconds());
    }
    if (lower === 'm' || lower === 'mm') {
      const isMinute = timeContext || /:\s*$/.test(sourceFormat.slice(0, sourceFormat.toLowerCase().indexOf(token.toLowerCase())));
      if (isMinute) {
        const minute = date.getUTCMinutes();
        return lower === 'mm' ? pad(minute) : String(minute);
      }
      const month = date.getUTCMonth() + 1;
      return lower === 'mm' ? pad(month) : String(month);
    }
    return token;
  });
}

function formatExcelNumber(value, format) {
  const mask = cleanNumberFormat(format);
  if (!mask || mask.toLowerCase() === 'general' || !/[0#?]/.test(mask)) return String(value);
  const percent = mask.includes('%');
  const numeric = percent ? value * 100 : value;
  const decimalMask = /\.([0#?]+)/.exec(mask)?.[1] || '';
  const requiredDecimals = (decimalMask.match(/0/g) || []).length;
  let rendered = numeric.toFixed(decimalMask.length);
  let [whole, fraction = ''] = rendered.split('.');
  if (decimalMask.includes('#')) fraction = fraction.replace(/0+$/, '');
  const integerDigits = (mask.split('.')[0].match(/0/g) || []).length;
  if (whole.replace('-', '').length < integerDigits) whole = whole[0] === '-'
    ? '-' + whole.slice(1).padStart(integerDigits, '0')
    : whole.padStart(integerDigits, '0');
  if (mask.split('.')[0].includes(',')) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return whole + (fraction ? '.' + fraction : requiredDecimals ? '.' + fraction : '') + (percent ? '%' : '');
}

function displaySpreadsheetCell(value, sheet, row, column) {
  if (value === null || value === undefined) return '';
  const format = spreadsheetCellFormat(sheet, row, column);
  if (value instanceof Date || (typeof value === 'number' && isDateNumberFormat(format))) {
    return formatExcelDate(value, format);
  }
  return typeof value === 'number' ? formatExcelNumber(value, format) : String(value);
}

function spreadsheetRows(sheet, displayValues = false) {
  return (sheet?.data || []).map((row, rowIndex) => row.map((value, columnIndex) =>
    displayValues ? displaySpreadsheetCell(value, sheet, rowIndex, columnIndex) : value));
}

export function saveLocationTemplate() {
  const rows = [
    LOCATION_HEADERS,
    ['AR18P1', 'Put Away / Replen Staging', 'Hazardous Storage']
  ];
  return download(buildWorkbook([
    { name: 'Locations', xml: worksheetXml(rows, [], [], false) }
  ]), 'location-import-template.xlsx');
}

/* Location imports use the exact three-column order shown in the template and sample CSV. */
export async function readLocationSheet(file) {
  const workbook = await readSpreadsheetWorkbook(file, 'locations');
  const sheet = firstWorksheet(workbook, false);
  if (!sheet) throw appError('The file has no worksheet.');
  const rows = spreadsheetRows(sheet, true);
  if (!rows.length) throw appError('The locations file is empty.');
  const headers = rows[0].map(value => String(value ?? '').replace(/^\uFEFF/, '').trim().toLowerCase());
  if (LOCATION_HEADERS.some((header, index) => headers[index] !== header.toLowerCase())) {
    throw appError('Use these columns in this order: ' + LOCATION_HEADERS.join(', ') + '.');
  }
  const items = [];
  for (let index = 1; index < rows.length; index++) {
    const values = rows[index];
    if (!values.some(value => String(value ?? '').trim())) continue;
    items.push({
      row: index + 1,
      locationCode: String(values[0] ?? '').trim(),
      locationType: String(values[1] ?? '').trim(),
      area: String(values[2] ?? '').trim()
    });
  }
  if (!items.length) throw appError('The file has no location rows.');
  return items;
}

export const PRODUCTIVITY_HEADERS = ['Time', 'User Name', 'Operator', 'Movement', 'Movement Type', 'Action', 'Description', 'Product Code', 'Product', 'From Location', 'To Location', 'Lpn', 'Qty To Move', 'Qty Moved'];

function csvFile(file) {
  return /\.csv$/i.test(file.name || '');
}

function csvError(message) {
  return appError(message);
}

async function* csvRecords(file) {
  if (!file.stream || typeof TextDecoder === 'undefined') {
    throw csvError('This browser does not support streaming CSV uploads.');
  }

  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let values = [], field = '', inQuotes = false, quotePending = false;
  let closedQuote = false, rowStarted = false, skipLf = false;
  const emitRecord = () => {
    const record = values;
    record.push(field);
    values = [];
    field = '';
    closedQuote = false;
    rowStarted = false;
    return record;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
      const records = [];

      for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (skipLf) {
          skipLf = false;
          if (char === '\n') continue;
        }
        if (quotePending) {
          quotePending = false;
          if (char === '"') {
            field += '"';
            rowStarted = true;
            continue;
          }
          inQuotes = false;
          closedQuote = true;
        }
        if (inQuotes) {
          if (char === '"') quotePending = true;
          else field += char;
          rowStarted = true;
          continue;
        }
        if (closedQuote && char !== ',' && char !== '\r' && char !== '\n') {
          throw csvError('The CSV file contains invalid quoting.');
        }
        if (char === '"') {
          if (field.length) throw csvError('The CSV file contains invalid quoting.');
          inQuotes = true;
          rowStarted = true;
        } else if (char === ',') {
          values.push(field);
          field = '';
          closedQuote = false;
          rowStarted = true;
        } else if (char === '\r' || char === '\n') {
          records.push(emitRecord());
          if (char === '\r') skipLf = true;
        } else {
          field += char;
          if (char.trim()) rowStarted = true;
        }
      }

      if (done) {
        if (quotePending) {
          quotePending = false;
          inQuotes = false;
          closedQuote = true;
        }
        if (inQuotes) throw csvError('The CSV file contains invalid quoting.');
        if (rowStarted || values.length || field.length) records.push(emitRecord());
      }
      for (const record of records) yield record;
      if (done) break;
    }
  } catch (error) {
    try { await reader.cancel(); } catch {}
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function validateImportHeaders(values, expected, emptyMessage, headerMessage) {
  if (!values) throw appError(emptyMessage);
  const headers = values.map(value => String(value ?? '').replace(/^\uFEFF/, '').trim().toLowerCase());
  if (headers.length !== expected.length || expected.some((header, index) => headers[index] !== header.toLowerCase())) {
    throw appError(headerMessage);
  }
}

function hasImportValues(values) {
  return values.some(value => String(value ?? '').trim());
}

function productivityItem(values, row) {
  const text = value => String(value ?? '').trim();
  return {
    row, time: text(values[0]), employeeNumber: text(values[1]), employeeName: text(values[2]),
    movement: text(values[3]), movementType: text(values[4]), action: text(values[5]), description: text(values[6]),
    productCode: text(values[7]), product: text(values[8]), fromLocation: text(values[9]), toLocation: text(values[10]),
    lpn: text(values[11]), qtyToMove: text(values[12]), qtyMoved: text(values[13])
  };
}

function grActivityItem(values, row) {
  const text = value => String(value ?? '').trim();
  return {
    row, time: text(values[0]), type: text(values[1]), booking: text(values[2]),
    productCode: text(values[3]), product: text(values[4]), bay: text(values[5]), userName: text(values[6]),
    operatorName: text(values[7]), bookingLineNo: text(values[8]), quantityBooked: text(values[9]),
    quantityReceived: text(values[10]), lpn: text(values[11])
  };
}

async function countCsvRows(file, expected, emptyMessage, headerMessage) {
  let recordNumber = 0, total = 0;
  for await (const values of csvRecords(file)) {
    recordNumber++;
    if (recordNumber === 1) validateImportHeaders(values, expected, emptyMessage, headerMessage);
    else if (hasImportValues(values)) total++;
  }
  if (!recordNumber) throw appError(emptyMessage);
  return total;
}

async function* csvImportBatches(file, expected, itemMapper, batchSize, label) {
  const headerMessage = 'Use these columns in this exact order: ' + expected.join(', ') + '.';
  const total = await countCsvRows(file, expected, 'The ' + label + ' file is empty.', headerMessage);
  if (!total) throw appError('The file has no ' + label + ' rows.');

  let recordNumber = 0, batch = [];
  for await (const values of csvRecords(file)) {
    recordNumber++;
    if (recordNumber === 1) {
      validateImportHeaders(values, expected, 'The ' + label + ' file is empty.', headerMessage);
      continue;
    }
    if (!hasImportValues(values)) continue;
    batch.push(itemMapper(values, recordNumber));
    if (batch.length === batchSize) {
      yield { items: batch, total };
      batch = [];
    }
  }
  if (batch.length) yield { items: batch, total };
}

async function readProductivityWorkbook(file) {
  const workbook = await readSpreadsheetWorkbook(file, 'productivity');
  const sheet = firstWorksheet(workbook);
  if (!sheet) throw appError('The file has no worksheet.');
  const rows = spreadsheetRows(sheet, true);
  if (!rows.length) throw appError('The productivity file is empty.');
  validateImportHeaders(rows[0], PRODUCTIVITY_HEADERS, 'The productivity file is empty.',
    'Use these columns in this exact order: ' + PRODUCTIVITY_HEADERS.join(', ') + '.');
  const items = [];
  for (let index = 1; index < rows.length; index++) {
    const values = rows[index];
    if (hasImportValues(values)) items.push(productivityItem(values, index + 1));
  }
  if (!items.length) throw appError('The file has no productivity rows.');
  return items;
}

export async function* readProductivityBatches(file, batchSize = 1000) {
  if (csvFile(file)) {
    yield* csvImportBatches(file, PRODUCTIVITY_HEADERS, productivityItem, batchSize, 'productivity');
    return;
  }
  const items = await readProductivityWorkbook(file);
  for (let start = 0; start < items.length; start += batchSize) {
    yield { items: items.slice(start, start + batchSize), total: items.length };
  }
}

export const GR_ACTIVITY_HEADERS = ['Date', 'Type', 'Booking', 'Product Code', 'Product', 'Bay', 'User', 'Operator', 'Booking Line No.', 'Quantity Booked', 'Quantity Received', 'LPN'];

async function readGrActivityWorkbook(file) {
  const workbook = await readSpreadsheetWorkbook(file, 'GR Activity');
  const sheet = firstWorksheet(workbook);
  if (!sheet) throw appError('The file has no worksheet.');
  const rows = spreadsheetRows(sheet, true);
  if (!rows.length) throw appError('The GR Activity file is empty.');
  validateImportHeaders(rows[0], GR_ACTIVITY_HEADERS, 'The GR Activity file is empty.',
    'Use these columns in this exact order: ' + GR_ACTIVITY_HEADERS.join(', ') + '.');
  const items = [];
  for (let index = 1; index < rows.length; index++) {
    const values = rows[index];
    if (hasImportValues(values)) items.push(grActivityItem(values, index + 1));
  }
  if (!items.length) throw appError('The file has no GR Activity rows.');
  return items;
}

export async function* readGrActivityBatches(file, batchSize = 1000) {
  if (csvFile(file)) {
    yield* csvImportBatches(file, GR_ACTIVITY_HEADERS, grActivityItem, batchSize, 'GR Activity');
    return;
  }
  const items = await readGrActivityWorkbook(file);
  for (let start = 0; start < items.length; start += batchSize) {
    yield { items: items.slice(start, start + batchSize), total: items.length };
  }
}

/* Reads the first worksheet of an Excel file into the row objects the import service expects. */
export async function readEmployeeSheet(file) {
  const workbook = await readSpreadsheetWorkbook(file, 'Excel');
  const sheet = firstWorksheet(workbook);
  if (!sheet) throw appError('The Excel file has no worksheet.');
  const sheetRows = spreadsheetRows(sheet);
  if (!sheetRows.length || !sheetRows[0]?.length) throw appError('Missing column "' + EMPLOYEE_ID_COLUMNS[0].header + '". Use the template.');
  const cellValue = (row, column) => {
    const value = sheetRows[row]?.[column];
    if (value === null || value === undefined) return null;
    const format = spreadsheetCellFormat(sheet, row, column);
    if (value instanceof Date || (typeof value === 'number' && isDateNumberFormat(format))) {
      const date = excelSerialDate(value);
      return date && !Number.isNaN(date.getTime())
        ? date.getUTCFullYear() + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate())
        : '';
    }
    return value;
  };
  var names = [], c, i, cols = employeeColumns(), map = [];
  for (c = 0; c < sheetRows[0].length; c++) names.push(headerKey(cellValue(0, c) === null ? '' : cellValue(0, c)));
  for (i = 0; i < cols.length; i++) {
    map[i] = -1;
    for (c = 0; c < names.length; c++) if (names[c] === headerKey(cols[i].header) || (cols[i].alias && names[c] === cols[i].alias)) map[i] = c;
    if (map[i] < 0 && cols[i].required) throw appError('Missing column "' + cols[i].header + '". Use the template.');
  }
  var rows = [], n = 1;
  for (var r = 1; r < sheetRows.length; r++) {
    n++;
    var row = { row: n }, any = false;
    for (i = 0; i < cols.length; i++) {
      var v = map[i] < 0 ? null : cellValue(r, map[i]);
      v = v === null || v === undefined ? '' : String(v);
      if (trim(v)) any = true;
      row[cols[i].key] = v;
    }
    if (any) {
      row.role = normalizeRoleCell(row.role);
      rows.push(row);
    }
  }
  return rows;
}
