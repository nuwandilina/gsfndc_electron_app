/* Shared UI widgets ported from hta-app/src/ui.js: icons, date/time pickers, option lists, cards, badges. */
import React from 'react';
import { S, val, $ } from './runtime.js';
import { MONTH_NAMES, pad, parseLocalDateTime, localDateTimeValue, incidentIsReviewed } from './util.js';
import MaterialDatePicker from './MaterialDatePicker.jsx';
import { Card } from '../components/ui.jsx';

const ICONS = {
  dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  warning: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  people: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  del: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  chart: 'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z',
  person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  expandMore: 'M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z',
  expandLess: 'M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z',
  chevronRight: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  refresh: 'M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z'
};

export function icon(name, size) {
  size = size || 20;
  return <svg width={size} height={size} viewBox="0 0 24 24"><path d={ICONS[name]} /></svg>;
}

/* ---------- date/time pickers (same select-based controls as the HTA) ---------- */

function selectOptions(from, to, labeler) {
  const out = [];
  for (let i = from; i <= to; i++) out.push(<option key={i} value={i}>{labeler ? labeler(i) : pad(i)}</option>);
  return out;
}
const monthLabel = m => MONTH_NAMES[m];
const yearLabel = y => y;

export function dtPicker(id, value, onchange) {
  const d = parseLocalDateTime(value) || new Date();
  return (
    <div className="dt-row incident-datetime-row">
      <MaterialDatePicker id={id} value={localDateTimeValue(d)} onChange={onchange} className="incident-date-picker" />
      <div className="incident-time-controls">
        <select className="form-control" id={id + '_h'} defaultValue={d.getHours()} onChange={onchange}>{selectOptions(0, 23)}</select>:
        <select className="form-control" id={id + '_i'} defaultValue={d.getMinutes()} onChange={onchange}>{selectOptions(0, 59)}</select>
      </div>
    </div>
  );
}

export function datePicker(id, value, onchange, disabled, onDateSelect) {
  return <MaterialDatePicker id={id} value={value} onChange={onchange} onDateSelect={onDateSelect} disabled={disabled} />;
}

export function attendanceDatePicker(id, value, onchange, disabled) {
  const d = parseLocalDateTime(value + 'T00:00') || new Date();
  const year = new Date().getFullYear();
  return (
    <div className="dt-row">
      <select disabled={disabled} className="form-control" id={id + '_d'} defaultValue={d.getDate()} onChange={onchange}>{selectOptions(1, 31)}</select>
      <select disabled={disabled} className="form-control" id={id + '_m'} defaultValue={d.getMonth()} onChange={onchange}>{selectOptions(0, 11, monthLabel)}</select>
      <select disabled={disabled} className="form-control" id={id + '_y'} defaultValue={d.getFullYear()} onChange={onchange}>{selectOptions(Math.min(year - 5, d.getFullYear()), year + 1, yearLabel)}</select>
    </div>
  );
}

export function timePicker(id, value, onchange, disabled) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || '');
  const d = new Date(), hour = match ? +match[1] : d.getHours(), minute = match ? +match[2] : d.getMinutes();
  return (
    <div className="dt-row">
      <select disabled={disabled} className="form-control" id={id + '_h'} defaultValue={hour} onChange={onchange}>{selectOptions(0, 23)}</select>:
      <select disabled={disabled} className="form-control" id={id + '_i'} defaultValue={minute} onChange={onchange}>{selectOptions(0, 59)}</select>
    </div>
  );
}

export function timeSelects(id, hour, minute) {
  return (
    <div className="dt-row time-select-row">
      <select className="form-control" id={id + '_h'} style={{ display: 'inline-block', width: 'auto' }} defaultValue={hour}>{selectOptions(0, 23)}</select> :{' '}
      <select className="form-control" id={id + '_i'} style={{ display: 'inline-block', width: 'auto' }} defaultValue={minute}>{selectOptions(0, 59)}</select>
    </div>
  );
}

export function readDate(id) {
  const day = +val(id + '_d'), month = +val(id + '_m'), year = +val(id + '_y');
  const d = new Date(year, month, day);
  if (d.getDate() !== day || d.getMonth() !== month || d.getFullYear() !== year) return '';
  return year + '-' + pad(month + 1) + '-' + pad(day);
}

export function readTime(id) {
  return pad(+val(id + '_h')) + ':' + pad(+val(id + '_i'));
}

export function writeTime(id, value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || '');
  if (!match) return;
  $(id + '_h').value = +match[1];
  $(id + '_i').value = +match[2];
}

export function readDt(id) {
  const day = +val(id + '_d'), month = +val(id + '_m'), year = +val(id + '_y'), hour = +val(id + '_h'), minute = +val(id + '_i');
  const d = new Date(year, month, day, hour, minute);
  if (d.getDate() !== day || d.getMonth() !== month) return '';
  return localDateTimeValue(d);
}

/* ---------- option lists ---------- */

/* Returns the <option> elements; pass the selected value to the <select> as defaultValue (selectedValue helper). */
export function optionList(items, blank) {
  const out = [];
  if (blank) out.push(<option key="__blank" value="">{blank}</option>);
  items.forEach((item, i) => {
    const value = typeof item === 'string' ? item : item.value;
    const label = typeof item === 'string' ? item : item.label;
    out.push(<option key={i} value={value}>{label}</option>);
  });
  return out;
}

/* The value an HTML select would show: the selected item if present, otherwise the first option. */
export function selectedValue(items, selected, blank) {
  for (const item of items) if ((typeof item === 'string' ? item : item.value) === selected) return selected;
  if (blank) return '';
  return items.length ? (typeof items[0] === 'string' ? items[0] : items[0].value) : '';
}

export function Select({ id, items, selected, blank, onChange, disabled, className, required }) {
  return (
    <select className={className || 'form-control'} id={id} defaultValue={selectedValue(items, selected, blank)} onChange={onChange} disabled={disabled} required={required}>
      {optionList(items, blank)}
    </select>
  );
}

/* ---------- logo, cards, badges ---------- */

export function logoImg(cls) {
  return <img className={cls} src="/gsf-logo.png" alt="GSF Car Parts" />;
}

export function statCard(label, value, cls, iconName, k) {
  return (
    <div className="col-md-3 col-6" key={k === undefined ? label : k}>
      <Card className={'stat ' + cls}>
        <div className="stat-ico">{icon(iconName, 26)}</div>
        <div><div className="num">{value}</div><div className="lbl">{label}</div></div>
      </Card>
    </div>
  );
}

export function reportCard(cols, title, body, sub, k) {
  return (
    <div className={'col-lg-' + cols} key={k === undefined ? title : k}>
      <Card>
        <h2>{title}{sub ? <> <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{'\u00b7 ' + sub}</span></> : null}</h2>
        {body}
      </Card>
    </div>
  );
}

export function sevBadge(severity) { return <span className={'badge sev-' + severity}>{severity}</span>; }
export function statusBadge(incident) {
  const reviewed = incidentIsReviewed(incident);
  return <span className={'badge ' + (reviewed ? 'st-Reviewed' : 'st-Pending')}>{reviewed ? 'Reviewed' : 'Pending review'}</span>;
}

export const VIVID = ['#43a047', '#1e88e5', '#fb8c00', '#8e24aa', '#00acc1', '#f4511e', '#3949ab', '#7cb342', '#d81b60', '#e53935'];

export function colorize(items, offset) {
  for (let i = 0; i < items.length; i++) if (!items[i].color) items[i].color = VIVID[(i + (offset || 0)) % VIVID.length];
  return items;
}

export function countBy(list, keyFn) {
  const counts = {}, order = [];
  for (const item of list) {
    const k = keyFn(item);
    if (k === null || k === '') continue;
    if (counts[k] === undefined) { counts[k] = 0; order.push(k); }
    counts[k]++;
  }
  const result = order.map(k => ({ label: k, value: counts[k] }));
  result.sort((a, b) => b.value - a.value);
  return result;
}

export function num(value) { const n = Number(value); return value === '' || value === null || value === undefined || !isFinite(n) ? 0 : n; }
export function round1(n) { return Math.round(n * 10) / 10; }

export function displayDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : (iso || '');
}

export function leaderLabel(number) {
  if (!number) return '';
  for (const l of S.leaders) if (l.number === number) return l.name + ' (' + number + ')';
  for (const e of S.employees) if (e.employeeNumber === number) return e.name + ' (' + number + ')';
  return number;
}

export function managerLabel(number) {
  if (!number) return '';
  for (const m of S.managers) if (m.number === number) return m.name + ' (' + number + ')';
  for (const e of S.employees) if (e.employeeNumber === number) return e.name + ' (' + number + ')';
  return number;
}

export function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function daysAgo(n) { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n); }
export function shortDay(d) { return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); }
export function drParseDate(k) { return new Date(+k.substr(0, 4), +k.substr(5, 2) - 1, +k.substr(8, 2)); }
