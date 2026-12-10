import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({
  root,
  configFile: path.join(root, 'vite.config.js'),
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }
});

let NewPlanningModel;
let groupedColumnChart;
try {
  ({ default: NewPlanningModel } = await vite.ssrLoadModule('/src/pages/NewPlanningModel.jsx'));
  ({ groupedColumnChart } = await vite.ssrLoadModule('/src/lib/charts.jsx'));
} finally {
  await vite.close();
}

test('New Planning Model renders all workbook inputs with unique labelled controls', () => {
  const html = renderToStaticMarkup(React.createElement(NewPlanningModel));
  assert.match(html, /<h1 class="page-title">New Planning Model<\/h1>/);
  assert.match(html, /<div class="page-sub">Inbound Receiving<\/div>/);
  assert.match(html, /<label for="inbound-planning-date_picker">Date<\/label>/);
  assert.match(html, /id="inbound-planning-date_picker"[^>]*aria-haspopup="dialog"/);
  assert.match(html, /class="material-date-trigger"/);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const formattedToday = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  assert.match(html, new RegExp(`<span>${formattedToday}</span>`));
  const [year, month, day] = today.split('-');
  assert.match(html, new RegExp(`id="inbound-planning-date_d"[^>]*value="${Number(day)}"`));
  assert.match(html, new RegExp(`id="inbound-planning-date_m"[^>]*value="${Number(month) - 1}"`));
  assert.match(html, new RegExp(`id="inbound-planning-date_y"[^>]*value="${year}"`));
  assert.match(html, /aria-label="Save Actual requested"/);
  for (const shift of [1, 2, 3]) {
    assert.match(html, new RegExp(`aria-label="Save Actual Completed in Shift ${shift}"`));
    assert.match(html, new RegExp(`aria-label="Edit Actual requested for Shift ${shift}"`));
    assert.match(html, new RegExp(`aria-label="Edit Revised Target Head Count for Shift ${shift}"`));
  }
  assert.ok((html.match(/class="planning-icon-btn"/g) || []).length >= 10);
  assert.doesNotMatch(html, />Save<\/button>/);
  const editableIds = [
    'inbound-required-pallets',
    'inbound-required-lines',
    'inbound-required-quantity',
    ...['shift1', 'shift2', 'shift3'].flatMap(shift => [
      `inbound-${shift}-pallets`,
      `inbound-${shift}-lines`,
      `inbound-${shift}-quantity`
    ])
  ];
  for (const id of editableIds) {
    assert.match(html, new RegExp(`<label[^>]*for="${id}">`));
    assert.match(html, new RegExp(`<input[^>]*id="${id}"[^>]*value="0"`));
    assert.doesNotMatch(html, new RegExp(`<input[^>]*id="${id}"[^>]*(?:readonly=""|aria-readonly="true")`));
  }
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.doesNotMatch(html, /aria-invalid="true"/);
});

test('planning charts retain negative carry-forward balances without negative SVG heights', () => {
  const html = renderToStaticMarkup(groupedColumnChart(
    [{ name: 'Remaining', color: '#123456' }],
    [{ label: 'Shift 2', values: [-5] }, { label: 'Shift 3', values: [15] }],
    { signed: true }
  ));
  assert.match(html, /Shift 2 - Remaining: -5/);
  assert.doesNotMatch(html, /height="-/);
  assert.match(html, />-5<\/text>/);
});

test('headcount outputs are read-only and round calculated headcount upward', () => {
  const html = renderToStaticMarkup(React.createElement(NewPlanningModel));
  assert.match(html, /<input[^>]*id="inbound-required-headcount"[^>]*readonly=""[^>]*value="0"/);
  const readonlyValues = {
    'inbound-budget-pallets': '650',
    'inbound-budget-lines': '2,200',
    'inbound-budget-quantity': '100,000',
    'inbound-budget-headcount': '38'
  };
  for (const shift of ['shift1', 'shift2', 'shift3']) {
    for (const field of ['pallets', 'lines', 'quantity']) {
      readonlyValues[`inbound-${shift}-requested-${field}`] = '0';
    }
    readonlyValues[`inbound-${shift}-requested-headcount`] = '0';
    readonlyValues[`inbound-${shift}-revised-target-pallets`] = '0.00';
    readonlyValues[`inbound-${shift}-revised-target-lines`] = '0.00';
    readonlyValues[`inbound-${shift}-revised-target-quantity`] = '0.00';
    readonlyValues[`inbound-${shift}-revised-headcount`] = '0';
    readonlyValues[`inbound-${shift}-actual-headcount`] = '0';
  }
  for (const [id, value] of Object.entries(readonlyValues)) {
    assert.match(html, new RegExp(`<input[^>]*id="${id}"[^>]*readonly=""[^>]*value="${value}"`));
  }
  assert.doesNotMatch(html, /Budgeted values are fixed/);
  for (const id of ['inbound-shift1-requested-pallets', 'inbound-shift1-requested-lines', 'inbound-shift1-requested-quantity',
    'inbound-shift2-requested-pallets', 'inbound-shift2-requested-lines', 'inbound-shift2-requested-quantity',
    'inbound-shift3-requested-pallets', 'inbound-shift3-requested-lines', 'inbound-shift3-requested-quantity']) {
    assert.match(html, new RegExp(`<input[^>]*id="${id}"[^>]*readonly=""[^>]*aria-readonly="true"`));
  }
  assert.match(html, /<input[^>]*id="inbound-required-pallets"[^>]*value="0"/);
  assert.doesNotMatch(html, /<input[^>]*id="inbound-required-pallets"[^>]*readonly=""/);
  const tables = [...html.matchAll(/<table class="table"[\s\S]*?<\/table>/g)].map(match => match[0]);
  assert.equal(tables.length, 4);
  assert.match(tables[0], /Budgeted/);
  assert.match(tables[0], /Actual requested/);
  assert.doesNotMatch(tables[0], /Revised Target|Actual Completed in Shift 1/);
  for (const [index, shiftNumber] of [1, 2, 3].entries()) {
    const table = tables[index + 1];
    assert.match(html, new RegExp(`<h2 id="inbound-shift${shiftNumber}-title">Shift ${shiftNumber}</h2>`));
    assert.match(table, new RegExp(`Actual requested for Shift ${shiftNumber}`));
    assert.match(table, /Revised Target based on Actual Head Count/);
    assert.match(table, new RegExp(`Actual Completed in Shift ${shiftNumber}`));
    assert.match(html, new RegExp(`aria-label="Edit Revised Target Head Count for Shift ${shiftNumber}"`));
    assert.match(html, new RegExp(`id="inbound-shift${shiftNumber}-revised-headcount"[^>]*readonly=""`));
    assert.doesNotMatch(table, />Budgeted<\/th>|>Actual requested<\/th>/);
    const requestedRow = table.indexOf(`<th scope="row">Actual requested for Shift ${shiftNumber}</th>`);
    const revisedTargetRow = table.indexOf('<th scope="row">Revised Target based on Actual Head Count</th>');
    const completedRow = table.indexOf(`<th scope="row">Actual Completed in Shift ${shiftNumber}</th>`);
    assert.ok(requestedRow >= 0 && requestedRow < revisedTargetRow && revisedTargetRow < completedRow);
  }
  assert.match(html, /Budgeted[\s\S]*650[\s\S]*2,200[\s\S]*100,000[\s\S]*38/);
  assert.match(html, /Actual requested/);
  assert.match(html, /Revised Target based on Actual Head Count/);
  const requestedRow = html.indexOf('<th scope="row">Actual requested</th>');
  const shift1Title = html.indexOf('<h2 id="inbound-shift1-title">Shift 1</h2>');
  const shift2Title = html.indexOf('<h2 id="inbound-shift2-title">Shift 2</h2>');
  const shift3Title = html.indexOf('<h2 id="inbound-shift3-title">Shift 3</h2>');
  assert.ok(requestedRow < shift1Title && shift1Title < shift2Title && shift2Title < shift3Title);
  assert.doesNotMatch(html, /Reverse calculation/);
  assert.doesNotMatch(html, /inbound-reverse-headcount/);
  assert.match(html, /Requested vs completed by shift/);
  assert.match(html, /Pallets, lines, and quantity are shown as a percentage of their respective budgets\./);
  assert.match(html, /Actual requested vs revised Head Count by shift/);
  assert.match(html, /Actual requested Head Count \(rounded up\) compared with Revised Head Count for each shift\./);
  assert.equal((html.match(/class="gcol-chart"/g) || []).length, 2);
  assert.ok(html.indexOf('<table') < html.indexOf('Requested vs completed by shift'));
});
