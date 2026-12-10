import React from 'react';
import { S, key } from '../lib/runtime.js';
import { ROLE } from '../lib/util.js';
import { icon, Select } from '../lib/widgets.jsx';
import { ResponsiveTable, PageHeader, Card } from '../components/ui.jsx';

/* <select> with a "-" blank that keeps a current value missing from the list (selectWithCurrent in the HTA). */
export function selectWithCurrent(id, items, current, onchange) {
  const list = items.slice(0);
  let found = !current;
  for (const it of list) if ((typeof it === 'string' ? it : it.value) === current) found = true;
  if (!found) list.push(current);
  return <Select id={id} items={list} selected={current} blank="-" onChange={onchange} />;
}

export function leaderChoices() {
  if (S.account && S.account.role === ROLE.TEAM_LEADER) {
    return <select className="form-control" id="ne_reportingLine" defaultValue={S.account.employeeNumber}><option value={S.account.employeeNumber}>{S.account.name + ' (' + S.account.employeeNumber + ')'}</option></select>;
  }
  return <Select id="ne_reportingLine" items={S.leaders.map(l => ({ value: l.number, label: l.name + ' (' + l.number + ')' }))} selected="" blank="-" />;
}

export function masterTable(items, deleteCall, timeColumn) {
  if (!items.length) return <p className="muted">Nothing added yet.</p>;
  return (
    <ResponsiveTable className="table"><tbody>
      {items.map(it => (
        <tr key={it.id}><td>{it.name}</td>{timeColumn ? <td>{it.time}</td> : null}
          <td className="text-right"><button className="btn btn-sm btn-outline-danger" onClick={() => deleteCall(it.id)}>{icon('del', 16)}Delete</button></td></tr>
      ))}
    </tbody></ResponsiveTable>
  );
}

export function simpleMaster(title, sub, addTitle, inputId, maxLength, onAdd, items, onDelete) {
  return (
    <>
      <PageHeader title={title} subtitle={sub} />
      <Card><h2>{addTitle}</h2><form className="form-inline" onSubmit={ev => { ev.preventDefault(); onAdd(); }}><input className="form-control mr-2" id={inputId} maxLength={maxLength} placeholder="Name" style={{ minWidth: 260 }} /><button className="btn btn-primary" type="submit">{icon('add', 18)}Add</button></form></Card>
      <Card><h2>Existing entries</h2><div id="masterList" key={key('masterList')}>{masterTable(items, onDelete, false)}</div></Card>
    </>
  );
}

export function attendanceStatusItems() {
  return S.attendanceStatuses.map(s => ({ value: s.code, label: s.code + ' - ' + s.description }));
}

export function attendanceLeaderItems() {
  return S.leaders.map(l => ({ value: l.number, label: l.name + ' (' + l.number + ')' }));
}
