import React from 'react';
import { S } from '../lib/runtime.js';
import { UI } from '../actions.js';
import { icon } from '../lib/widgets.jsx';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';

export function pageAttendanceStatuses() {
  const item = S.attendanceStatuses[S.attendanceStatusEdit], editing = !!item;
  return (
    <>
      <PageHeader title="Attendance statuses" subtitle="Manage status codes and descriptions available on the attendance form." />
      <Card><h2>{editing ? 'Edit attendance status' : 'Add attendance status'}</h2><form onSubmit={ev => { ev.preventDefault(); UI.saveAttendanceStatus(); }}><div className="form-row">
        <FormField id="ats_code" label="Status code" className="form-group col-md-4"><input className="form-control" id="ats_code" maxLength="10" defaultValue={editing ? item.code : ''} /></FormField>
        <FormField id="ats_description" label="Description" className="form-group col-md-8"><input className="form-control" id="ats_description" maxLength="100" defaultValue={editing ? item.description : ''} /></FormField></div>
        <button className="btn btn-primary mr-2" type="submit">{icon(editing ? 'check' : 'add', 18)}{editing ? 'Save changes' : 'Add status'}</button>
        {editing ? <button className="btn btn-outline-secondary" type="button" onClick={() => UI.cancelAttendanceStatusEdit()}>Cancel</button> : null}</form></Card>
      <Card><h2>Available statuses</h2>
        {!S.attendanceStatuses.length ? <p className="muted">No attendance statuses have been added.</p> : (
          <ResponsiveTable className="table"><thead><tr><th>Code</th><th>Description</th><th></th></tr></thead><tbody>
            {S.attendanceStatuses.map((status, i) => (
              <tr key={status.id}><td>{status.code}</td><td>{status.description}</td><td className="text-right text-nowrap">
                <button className="btn btn-sm btn-outline-primary mr-1" title="Edit" onClick={() => UI.editAttendanceStatus(i)}>{icon('edit', 16)}</button>
                <button className="btn btn-sm btn-outline-danger" title="Delete" onClick={() => UI.deleteAttendanceStatus(status.id)}>{icon('del', 16)}</button></td></tr>
            ))}
          </tbody></ResponsiveTable>
        )}
      </Card>
    </>
  );
}
