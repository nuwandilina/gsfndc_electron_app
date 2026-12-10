import React from 'react';
import { S, key } from '../lib/runtime.js';
import { ROLE, ROLE_LABELS, creatableRoles } from '../lib/util.js';
import { icon, Select } from '../lib/widgets.jsx';
import { typeNames, financeNames, skillNames, shiftNames, managerItems } from '../lib/data.js';
import { employeeHeaders } from '../lib/xlsx.js';
import { UI } from '../actions.js';
import { Card, FormField, PageHeader } from '../components/ui.jsx';
import { leaderChoices } from './EmployeePageHelpers.jsx';

export function pageAddEmployee() {
  const roles = creatableRoles(S.account).map(r => ({ value: r, label: ROLE_LABELS[r] }));
  const field = (id, label, type, extra) => (
    <FormField id={id} label={label} className="form-group col-md-4"><input className="form-control" id={id} type={type} autoComplete="off" {...(extra || {})} /></FormField>
  );
  const sel = (id, label, items, onchange) => (
    <FormField id={id} label={label} className="form-group col-md-4"><Select id={id} items={items} selected="" blank="-" onChange={onchange} /></FormField>
  );
  const r = S.importResult;
  return (
    <>
      <PageHeader title="Add employees" subtitle="Create an employee account with the form, or upload an Excel file to create many at once." />
      <Card><h2>Employee form</h2><form onSubmit={ev => { ev.preventDefault(); UI.createEmployee(); }}><div className="form-row">
        {field('ne_number', 'Employee number *', 'text', { required: true, onInput: ev => { const username = document.getElementById('ne_username'); if (username && username.dataset.userEdited !== 'true') username.value = ev.currentTarget.value.trim().toUpperCase(); } })}{field('ne_username', 'Username *', 'text', { required: true, onInput: ev => { ev.currentTarget.dataset.userEdited = 'true'; } })}{field('ne_name', 'Full name *', 'text', { required: true })}{field('ne_phone', 'Telephone', 'text')}{field('ne_email', 'Email', 'email')}
        <FormField id="ne_role" label="Role" className="form-group col-md-4"><Select id="ne_role" items={roles} selected={ROLE.NORMAL_USER} /></FormField>
        {field('ne_pass', 'Initial password * (min 8 characters)', 'password', { required: true, minLength: 8 })}
        {field('ne_startDate', 'Start date (dd/mm/yyyy)', 'text', { maxLength: 10 })}{sel('ne_shift', 'Shift', shiftNames(), () => UI.shiftChanged())}{field('ne_shiftTime', 'Shift time (from shift)', 'text', { readOnly: true })}
        {sel('ne_employmentType', 'Core/Agency', typeNames())}
        {sel('ne_finance', 'Finance', financeNames())}{sel('ne_skillTask', 'Skill/Task', skillNames())}<FormField id="ne_reportingLine" label="Reporting line (Team Leader)" className="form-group col-md-4">{leaderChoices()}</FormField>
        {sel('ne_reportingManager', 'Reporting manager', managerItems(''))}
        {field('ne_holidayEntitled', 'Entitled holiday', 'text')}{field('ne_holidayTaken', 'Holiday taken', 'text')}{field('ne_holidayLeft', 'Holidays left (blank = entitled - taken)', 'text')}
        {field('ne_sick', 'Sick', 'text')}{field('ne_awol', 'AWOL', 'text')}{field('ne_authorised', 'Authorised', 'text')}
      </div><button className="btn btn-primary" type="submit">{icon('add', 18)}Create employee</button></form></Card>
      <Card><h2>Upload Excel</h2><p className="muted">{'Use an .xlsx file with these columns in row 1: ' + employeeHeaders().join(', ') +
        '. Only Emp ID and Emp Name are required; Telephone, Email, Role and Password are optional extra columns at the end (Role defaults to Normal user; a missing Password becomes the Emp ID, so ask the employee to change it). Dates as dd/mm/yyyy. Shift, Core/Agency, Finance and Skill/Task must already exist in their master lists; Reporting Line must be a Team Leader (employee number, or "Name (number)"); Reporting Manager (optional) must be a Manager in the same format; Shift Time is filled from the shift.'}</p>
        <div className="form-group"><input className="form-control" type="file" id="ne_file" accept=".xlsx" /></div>
        <button className="btn btn-primary mr-2" onClick={() => UI.importEmployees()}>{icon('add', 18)}Upload Excel</button>
        <button className="btn btn-outline-primary" onClick={() => UI.employeeTemplate()}>Download template</button>
        <div id="importResult" className="mt-3" key={key('importResult')}>{r ? (
          <>
            <div className={'alert alert-' + (r.errors.length ? 'warning' : 'success')}>{r.created + ' employee(s) created, ' + r.errors.length + ' skipped.'}</div>
            {r.errors.length ? <ul className="small">{r.errors.map((err, i) => <li key={i}>{err}</li>)}</ul> : null}
          </>
        ) : null}</div></Card>
    </>
  );
}
