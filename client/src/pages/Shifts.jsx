import React from 'react';
import { S } from '../lib/runtime.js';
import { UI } from '../actions.js';
import { icon, timeSelects } from '../lib/widgets.jsx';
import { Card, FormField, PageHeader } from '../components/ui.jsx';
import { masterTable } from './EmployeePageHelpers.jsx';

export function pageShifts() {
  return (
    <>
      <PageHeader title="Shift master" subtitle="Shifts and their times. The time loads automatically when a shift is chosen on the employee form." />
      <Card><h2>Add shift</h2><form onSubmit={ev => { ev.preventDefault(); UI.addShift(); }}><div className="form-row">
        <FormField id="sh_name" label="Shift name" className="form-group col-md-4"><input className="form-control" id="sh_name" maxLength="60" /></FormField>
        <FormField label="Start time" className="form-group col-md-4"><div>{timeSelects('sh_s', 6, 0)}</div></FormField>
        <FormField label="End time" className="form-group col-md-4"><div>{timeSelects('sh_e', 14, 0)}</div></FormField></div>
        <button className="btn btn-primary" type="submit">{icon('add', 18)}Add</button></form></Card>
      <Card><h2>Existing shifts</h2><div id="masterList">{masterTable(S.shifts, id => UI.deleteShift(id), true)}</div></Card>
    </>
  );
}
