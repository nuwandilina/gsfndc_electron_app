import React from 'react';
import { S, key } from '../lib/runtime.js';
import { ROLE, INCIDENT_SEVERITIES, MAX_IMAGES, isManagerAccount, incidentIsReviewed, canEditIncident, canDeleteIncident, formatDateTime, localDateTimeValue } from '../lib/util.js';
import { icon, dtPicker, Select, sevBadge, statusBadge } from '../lib/widgets.jsx';
import { filteredIncidents } from '../lib/data.js';
import { UI } from '../actions.js';
import { Card, PageHeader } from '../components/ui.jsx';

const MID = ' \u00b7 ';

function areaItems() { return S.areas.map(a => a.name); }
function incidentCategoryItems() { return S.incidentCategories.map(category => category.name); }
function leaderItems() {
  if (S.account && S.account.role === ROLE.TEAM_LEADER) return [{ value: S.account.employeeNumber, label: S.account.name + ' (' + S.account.employeeNumber + ')' }];
  return S.leaders.map(l => ({ value: l.number, label: l.name + ' (' + l.number + ')' }));
}

function incidentFields(p, v, withLeader) {
  const tl = S.account && S.account.role === ROLE.TEAM_LEADER;
  return (
    <>
      <div className="form-group"><label htmlFor={p + 'title'}>Title</label><input className="form-control" id={p + 'title'} maxLength="120" defaultValue={v.title} /></div>
      <div className="form-row"><div className="form-group col-md-4"><label htmlFor={p + 'type'}>Category</label><Select id={p + 'type'} items={incidentCategoryItems()} selected={v.type} blank="Select category" /></div>
        <div className="form-group col-md-4"><label htmlFor={p + 'severity'}>Severity</label><Select id={p + 'severity'} items={INCIDENT_SEVERITIES} selected={v.severity} /></div></div>
      <div className="form-row"><div className="form-group col-md-4"><label htmlFor={p + 'area'}>Warehouse area</label><Select id={p + 'area'} items={areaItems()} selected={v.location} blank="Select area" /></div>
        <div className="form-group col-md-4"><label htmlFor={p + 'dt_picker'}>Date and time of incident</label>{dtPicker(p + 'dt', v.occurredAt)}</div></div>
      {withLeader ? (
        <div className="form-group"><label htmlFor={p + 'leader'}>{'Team leader' + (tl ? '' : ' (optional)')}</label>
          <Select id={p + 'leader'} items={leaderItems()} selected={tl ? S.account.employeeNumber : v.assignedTeamLeaderNumber} blank={tl ? null : 'Not assigned'} disabled={tl} /></div>
      ) : null}
      <div className="form-group"><label htmlFor={p + 'desc'}>Description</label><textarea className="form-control" id={p + 'desc'} rows="5" maxLength="3000" defaultValue={v.description} /></div>
    </>
  );
}

export function pageReport() {
  const blank = { title: '', type: S.incidentCategories[0]?.name || '', severity: INCIDENT_SEVERITIES[0], location: '', occurredAt: localDateTimeValue(new Date()), description: '', assignedTeamLeaderNumber: '' };
  return (
    <>
      <PageHeader title="Report incident" subtitle={'Describe what happened. Attach up to ' + MAX_IMAGES + ' photos (8 MB each).'} /><Card>
        {!S.areas.length ? <div className="alert alert-info">No warehouse areas exist yet. A Super Admin must add areas under Warehouse maintenance before incidents can be reported.</div> : null}
        {!S.incidentCategories.length ? <div className="alert alert-info">No incident categories are configured. Ask a manager to add a category before reporting an incident.</div> : null}
        {incidentFields('r_', blank, true)}
        <div className="form-group"><label>Photos</label><br /><input type="file" id="r_files" accept="image/png,image/jpeg,image/gif,image/webp" multiple onChange={e => UI.pickFiles(e.target)} /><div id="r_pending" key={key('r_pending')}>{renderPending()}</div></div>
        <button className="btn btn-primary" disabled={!S.incidentCategories.length} onClick={() => UI.submitReport()}>Submit report</button></Card>
    </>
  );
}

function renderPending() {
  return S.pending.map((f, i) => (
    <span className="pending-file" key={i}>{f.name + ' (' + Math.round(f.size / 1024) + ' KB)'}<button title="Remove" onClick={() => UI.removePending(i)}>{'\u00d7'}</button></span>
  ));
}

export function pageLog() {
  return (
    <>
      <PageHeader title="Incident log" subtitle={isManagerAccount(S.account) ? 'Every reported incident.' : 'The incidents you reported.'} />
      <Card><div className="form-row"><div className="col-md-8 mb-2"><input className="form-control" id="f_text" placeholder="Search title, area, reporter..." defaultValue={S.filterText} onKeyUp={() => UI.filter()} /></div>
        <div className="col-md-4 mb-2"><Select id="f_status" items={['Pending review', 'Reviewed']} selected={S.filterStatus} blank="All statuses" onChange={() => UI.filter()} /></div></div></Card>
      <div id="incList" key={key('incList')}>{renderIncidentList()}</div>
    </>
  );
}

function renderIncidentList() {
  const list = filteredIncidents();
  if (!list.length) return <div className="m-card muted">No incidents match.</div>;
  return list.map(n => incidentItem(n));
}

function incidentItem(n) {
  const open = !!S.open[n.id];
  return (
    <div className="acc-item" id={'inc_' + n.id} key={n.id}><div className="acc-head" onClick={() => UI.toggle(n.id)}><div className="title">{n.title}
      <div className="meta">{n.location + MID + formatDateTime(n.occurredAt) + MID + n.reporterName}</div></div>{sevBadge(n.severity)}{statusBadge(n)}</div>
      {open ? <div className="acc-body">{S.editing === n.id ? editForm(n) : incidentDetails(n)}</div> : null}
    </div>
  );
}

function incidentDetails(n) {
  const a = S.account, imgs = S.images[n.id];
  return (
    <>
      <div className="kv"><div><div className="k">Category</div>{n.type}</div><div><div className="k">Area</div>{n.location}</div><div><div className="k">Occurred</div>{formatDateTime(n.occurredAt)}</div>
        <div><div className="k">Reported by</div>{n.reporterName + ' (' + n.reporterNumber + ')'}</div><div><div className="k">Reported</div>{formatDateTime(n.createdAt)}</div>
        <div><div className="k">Team leader</div>{n.assignedTeamLeaderName || 'Not assigned'}</div></div>
      <div className="k muted" style={{ fontSize: 11, textTransform: 'uppercase' }}>Description</div><div className="desc">{n.description}</div>
      {n.images.length ? (
        <div className="mt-3"><button className="btn btn-sm btn-outline-primary" onClick={() => UI.showImages(n.id)}>{'View ' + n.images.length + ' attachment' + (n.images.length > 1 ? 's' : '')}</button>
          <div className="thumbs" id={'imgs_' + n.id}>{imgs ? imgs.map((img, i) => <img key={i} alt={img.name} src={img.src} />) : null}</div></div>
      ) : null}
      {incidentIsReviewed(n) ? (
        <div className="alert alert-success mt-3 mb-2"><strong>{'Reviewed' + (n.reviewedBy ? ' by ' + n.reviewedBy : '')}</strong>{n.reviewedAt ? ' on ' + formatDateTime(n.reviewedAt) : ''}
          {n.reviewComment ? <div style={{ whiteSpace: 'pre-wrap' }}>{n.reviewComment}</div> : null}</div>
      ) : null}
      {isManagerAccount(a) ? (
        <div className="mt-3"><label htmlFor={'rc_' + n.id}>Reviewer comment</label><textarea className="form-control" id={'rc_' + n.id} rows="2" maxLength="2000" defaultValue={n.reviewComment} />
          <div className="mt-2"><button className="btn btn-sm btn-primary mr-2" onClick={() => UI.review(n.id, 'Reviewed')}>{icon('check', 16)}Mark reviewed</button>
            {incidentIsReviewed(n) ? <button className="btn btn-sm btn-outline-primary" onClick={() => UI.review(n.id, 'Pending review')}>Reopen</button> : null}</div></div>
      ) : null}
      <div className="mt-3">
        {canEditIncident(n, a) ? <button className="btn btn-sm btn-outline-primary mr-2" onClick={() => UI.edit(n.id)}>{icon('edit', 16)}Edit</button> : null}
        {canDeleteIncident(n, a) ? <button className="btn btn-sm btn-outline-danger" onClick={() => UI.remove(n.id)}>{icon('del', 16)}Delete</button> : null}
      </div>
    </>
  );
}

function editForm(n) {
  return (
    <div className="mt-3">{incidentFields('e_', n, false)}<button className="btn btn-primary mr-2" onClick={() => UI.saveEdit(n.id)}>Save changes</button><button className="btn btn-outline-primary" onClick={() => UI.cancelEdit()}>Cancel</button></div>
  );
}
