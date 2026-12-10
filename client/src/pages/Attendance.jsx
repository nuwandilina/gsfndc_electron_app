import React from 'react';
import { S, key } from '../lib/runtime.js';
import { isManagerAccount } from '../lib/util.js';
import { Select, attendanceDatePicker, timePicker, icon } from '../lib/widgets.jsx';
import { UI } from '../actions.js';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';
import { attendanceLeaderItems, attendanceStatusItems } from './EmployeePageHelpers.jsx';

function attendanceTable() {
  const editable = isManagerAccount(S.account);
  const head = <thead><tr><th className="att-check" aria-label="Attendance selection" /><th>Employee number</th><th>Name</th><th>Finance</th><th>Skill/Task</th><th>Date</th><th>Time</th><th>Attendance</th></tr></thead>;
  if (!S.attendance.length) return <ResponsiveTable className="table">{head}<tbody><tr><td colSpan="8" className="muted">No employees are allocated to this team leader.</td></tr></tbody></ResponsiveTable>;
  return (
    <ResponsiveTable className="table">{head}<tbody>
      {S.attendance.map((employee, i) => (
        <tr key={employee.employeeNumber + ':' + i}><td className="att-check"><input type="checkbox" id={'att_chk_' + i} defaultChecked={!!employee.status} disabled aria-label={'Attendance selected for ' + employee.name} /></td>
          <td>{employee.employeeNumber}</td><td>{employee.name}</td><td>{employee.finance}</td><td>{employee.skillTask}</td>
          <td className="att-lock">{attendanceDatePicker('att_' + i, employee.attendanceDate, () => UI.attendanceDateChanged(i), !editable)}</td>
          <td className="att-lock">{timePicker('att_' + i, employee.attendanceTime, editable ? () => UI.attendanceTimeChanged(i) : undefined, !editable)}</td>
          <td><Select id={'att_status_' + i} items={attendanceStatusItems()} selected={employee.status} blank="Select attendance" onChange={() => UI.attendanceStatusChanged(i)} /></td></tr>
      ))}
    </tbody></ResponsiveTable>
  );
}

export function pageAttendance() {
  const managerView = isManagerAccount(S.account);
  const noLeader = managerView && !S.attendanceLeaderNumber;
  return (
    <>
      <PageHeader title="Attendance" subtitle={'Record attendance for employees allocated to ' + (managerView ? 'the selected team leader.' : 'you.')} />
      <Card>
        {managerView ? <FormField id="attendanceLeader" label="Team leader"><Select id="attendanceLeader" items={attendanceLeaderItems()} selected={S.attendanceLeaderNumber} blank="Select team leader" onChange={() => UI.attendanceLeaderChanged()} /></FormField> : null}
        <div id="attendanceRows" key={key('attendanceRows')}>{noLeader ? <p className="muted">Select a team leader to load their allocated employees.</p> : attendanceTable()}</div>
        <button className="btn btn-primary" onClick={() => UI.saveAttendance()} disabled={noLeader}>{icon('check', 18)}Save attendance</button></Card>
    </>
  );
}
