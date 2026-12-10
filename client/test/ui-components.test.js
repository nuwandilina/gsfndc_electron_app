import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const clientRoot = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({
  root: clientRoot,
  configFile: path.join(clientRoot, 'vite.config.js'),
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true }
});

let components;
try {
  components = await vite.ssrLoadModule('/src/components/ui.jsx');
} finally {
  await vite.close();
}

const { Card, PageHeader, ResponsiveTable, FormField } = components;
const markup = element => renderToStaticMarkup(element);

test('PageHeader renders its subtitle and action inside the shared header classes', () => {
  const html = markup(React.createElement(PageHeader, {
    title: 'Employees',
    subtitle: 'Manage the team',
    actions: React.createElement('button', { type: 'button' }, 'Add employee')
  }));

  assert.match(html, /<div class="page-head">/);
  assert.match(html, /<h1 class="page-title">Employees<\/h1>/);
  assert.match(html, /<div class="page-sub">Manage the team<\/div>/);
  assert.match(html, /<button type="button">Add employee<\/button>/);
});

test('Card forwards element, classes, attributes, and children', () => {
  const html = markup(React.createElement(Card, {
    as: 'section',
    className: 'employee-card',
    id: 'employee-summary',
    title: 'Employee summary',
    'data-testid': 'employee-card'
  }, 'Employee details'));

  assert.equal(
    html,
    '<section class="m-card employee-card" id="employee-summary" title="Employee summary" data-testid="employee-card">Employee details</section>'
  );
});

test('ResponsiveTable retains wrapper and table classes while forwarding table props', () => {
  const html = markup(React.createElement(ResponsiveTable, {
    className: 'table table-striped',
    wrapperClassName: 'employee-table-wrap',
    'aria-label': 'Employees'
  }, React.createElement('tbody', null,
    React.createElement('tr', null, React.createElement('td', null, 'Alex'))
  )));

  assert.equal(
    html,
    '<div class="table-responsive employee-table-wrap"><table class="table table-striped" aria-label="Employees"><tbody><tr><td>Alex</td></tr></tbody></table></div>'
  );
});

test('FormField associates its visible label with the child control id', () => {
  const html = markup(React.createElement(FormField, {
    id: 'employee-number',
    label: 'Employee number',
    className: 'form-group employee-number-field'
  }, React.createElement('input', { id: 'employee-number', name: 'employeeNumber' })));

  assert.equal(
    html,
    '<div class="form-group employee-number-field"><label for="employee-number">Employee number</label><input id="employee-number" name="employeeNumber"/></div>'
  );
});
