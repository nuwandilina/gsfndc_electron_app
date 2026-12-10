import React from 'react';
import { S } from '../lib/runtime.js';
import { ROLE, ROLE_LABELS, ROLE_ORDER } from '../lib/util.js';
import { icon, Select, displayDate, leaderLabel, managerLabel } from '../lib/widgets.jsx';
import { typeNames, skillNames, financeNames, shiftNames, managerItems, employeeSearchText, employeeMatchCount } from '../lib/data.js';
import { UI } from '../actions.js';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';
import { selectWithCurrent } from './EmployeePageHelpers.jsx';

export function pageEmployees() {
  const teamLeader = S.account.role === ROLE.TEAM_LEADER;
  return (
    <>
      <PageHeader title="Edit employees" subtitle={teamLeader ? 'Update details for employees allocated to you.' : 'Update employee details, roles and HR fields.'} />
      {S.empEdit >= 0 && S.employees[S.empEdit] ? employeeEditForm(S.employees[S.empEdit]) : null}
      <Card><div className="form-group"><input className="form-control" id="empSearch" type="text" autoComplete="off" placeholder="Search by number, name, role, shift, finance, skill, reporting line..." defaultValue={S.empSearch} onKeyUp={() => UI.searchEmployees()} /></div>
        <ResponsiveTable className="table employee-table" wrapperClassName="employee-table-responsive"><thead><tr><th>Number</th><th>Username</th><th>Name</th><th>Role</th><th>Shift</th><th>Core/Agency</th><th>Finance</th><th>Skill/Task</th><th>Reporting line</th><th>Reporting manager</th><th>Actions</th></tr></thead><tbody>
          {S.employees.map((e, i) => {
            const hide = S.empSearch && employeeSearchText(e).indexOf(S.empSearch.toLowerCase()) < 0;
            return (
              <tr key={e.employeeNumber + ':' + i} id={'emRow_' + i} style={hide ? { display: 'none' } : undefined} className={S.empEdit === i ? 'table-active' : undefined}><td data-label="Number">{e.employeeNumber}</td><td data-label="Username">{e.username}</td><td data-label="Name">{e.name}</td><td data-label="Role">{ROLE_LABELS[e.role] || e.role}</td><td data-label="Shift">{e.shift}</td><td data-label="Core/Agency">{e.employmentType}</td>
                <td data-label="Finance">{e.finance}</td><td data-label="Skill/Task">{e.skillTask}</td><td data-label="Reporting line">{leaderLabel(e.reportingLine)}</td><td data-label="Reporting manager">{managerLabel(e.reportingManager)}</td><td data-label="Actions" className="text-nowrap text-right">
                  <button className="btn btn-sm btn-outline-primary mr-1" title="Edit" onClick={() => UI.editEmployee(i)}>{icon('edit', 18)}</button>
                  {teamLeader ? null : <button className="btn btn-sm btn-outline-danger" title="Delete" onClick={() => UI.deleteEmployee(i)}>{icon('del', 18)}</button>}</td></tr>
            );
          })}
        </tbody></ResponsiveTable><p className="muted" id="empNoMatch" style={S.empSearch && !employeeMatchCount() ? undefined : { display: 'none' }}>No employees match the search.</p></Card>
    </>
  );
}

function employeeEditForm(e) {
  const teamLeader = S.account.role === ROLE.TEAM_LEADER;
  const usernameEditable = S.account.role === ROLE.SUPER_ADMIN;
  const roles = ROLE_ORDER.map(r => ({ value: r, label: ROLE_LABELS[r] }));
  const field = (id, label, value, extra) => (
    <FormField id={id} label={label} className="form-group col-md-4"><input className="form-control" id={id} type="text" autoComplete="off" defaultValue={value} {...(extra || {})} /></FormField>
  );
  const pick = (id, label, items, current, onchange) => (
    <FormField id={id} label={label} className="form-group col-md-4">{selectWithCurrent(id, items, current, onchange)}</FormField>
  );
  const leaders = S.leaders.map(l => ({ value: l.number, label: l.name + ' (' + l.number + ')' }));
  if (e.reportingLine && !leaders.some(l => l.value === e.reportingLine)) leaders.push({ value: e.reportingLine, label: leaderLabel(e.reportingLine) });
  return (
    <Card id="empEditCard"><h2>{'Edit ' + e.name + ' (' + e.employeeNumber + ')'}</h2><form onSubmit={ev => { ev.preventDefault(); UI.saveEmployee(); }}><div className="form-row">
      {field('ee_number', 'Employee number', e.employeeNumber, teamLeader ? { readOnly: true } : null)}{field('ee_name', 'Full name', e.name)}{field('ee_phone', 'Telephone', e.telephone)}{field('ee_email', 'Email', e.contactEmail)}
      {field('ee_username', 'Username', e.username, usernameEditable ? null : { readOnly: true })}
      {teamLeader ? field('ee_role_display', 'Role', ROLE_LABELS[e.role] || e.role, { readOnly: true }) : pick('ee_role', 'Role', roles, e.role)}
      {field('ee_startDate', 'Start date (dd/mm/yyyy)', displayDate(e.startDate), { maxLength: 10 })}
      {pick('ee_shift', 'Shift', shiftNames(), e.shift, () => UI.editShiftChanged())}{field('ee_shiftTime', 'Shift time (from shift)', e.shiftTime, { readOnly: true })}
      {pick('ee_employmentType', 'Core/Agency', typeNames(), e.employmentType)}{pick('ee_finance', 'Finance', financeNames(), e.finance)}{pick('ee_skillTask', 'Skill/Task', skillNames(), e.skillTask)}
      {teamLeader ? null : <>{pick('ee_reportingLine', 'Reporting line (Team Leader)', leaders, e.reportingLine)}{pick('ee_reportingManager', 'Reporting manager', managerItems(e.reportingManager), e.reportingManager)}</>}
      <div className="form-group col-md-4"><label htmlFor="ee_isActive">Employee status</label><div><label className="d-flex align-items-center mb-0"><input id="ee_isActive" type="checkbox" defaultChecked={e.isActive !== false} aria-label="Active employee" onChange={() => UI.employeeStatusChanged()} /><span className="ml-2">Active</span></label></div></div>
      <FormField id="ee_inactiveReason" label="Inactive reason" className="form-group col-md-4"><input className="form-control" id="ee_inactiveReason" type="text" autoComplete="off" maxLength={500} defaultValue={e.inactiveReason || ''} disabled={e.isActive !== false} required={e.isActive === false} /></FormField>
      {field('ee_holidayEntitled', 'Entitled holiday', e.holidayEntitled)}{field('ee_holidayTaken', 'Holiday taken', e.holidayTaken)}{field('ee_holidayLeft', 'Holidays left (blank = entitled - taken)', e.holidayLeft)}
      {field('ee_sick', 'Sick', e.sick)}{field('ee_awol', 'AWOL', e.awol)}{field('ee_authorised', 'Authorised', e.authorised)}
    </div><button className="btn btn-primary mr-2" type="submit">{icon('check', 18)}Update employee</button>
      <button className="btn btn-outline-secondary" type="button" onClick={() => UI.editEmployee(-1)}>Cancel</button></form></Card>
  );
}
