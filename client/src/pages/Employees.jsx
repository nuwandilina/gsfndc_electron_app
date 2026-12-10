import { S, key } from '../lib/runtime.js';
import { icon, Select } from '../lib/widgets.jsx';
import { UI } from '../actions.js';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';
import { attendanceLeaderItems } from './EmployeePageHelpers.jsx';

export function pagePlanningModelMetrics() {
  const item = S.planningMetrics.find(metric => metric.id === S.planningMetricEditId);
  const editing = !!item;
  return (
    <>
      <PageHeader title="Planning Model Metrics" subtitle="Create and update metrics used by the planning model." />
      <Card>
        <h2>{editing ? 'Update Planning Model Metric' : 'Add Planning Model Metric'}</h2>
        <form onSubmit={ev => { ev.preventDefault(); UI.savePlanningModelMetric(); }}>
          <div className="form-row">
          <FormField id="pmm_name" label="Metric name" className="form-group col-md-8">
            <input className="form-control" id="pmm_name" maxLength="100" required defaultValue={editing ? item.name : ''} />
          </FormField>
          <FormField id="pmm_order" label="Order number" className="form-group col-md-4">
            <input className="form-control" id="pmm_order" type="number" min="1" step="1" required defaultValue={editing ? item.order : S.planningMetrics.length + 1} />
          </FormField>
          </div>
          <button className="btn btn-primary mr-2" type="submit">{editing ? 'Save changes' : 'Add metric'}</button>
          {editing ? <button className="btn btn-outline-secondary" type="button" onClick={() => UI.cancelPlanningModelMetricEdit()}>Cancel</button> : null}
        </form>
      </Card>
      <Card>
        <h2>Existing metrics</h2>
        {!S.planningMetrics.length ? <p className="muted">No Planning Model Metrics have been added.</p> : (
          <ResponsiveTable className="table"><thead><tr><th>Order</th><th>Metric name</th><th></th></tr></thead><tbody>
            {S.planningMetrics.map(metric => (
              <tr key={metric.id}><td>{metric.order}</td><td>{metric.name}</td><td className="text-right">
                <button className="btn btn-sm btn-outline-primary mr-2" onClick={() => UI.editPlanningModelMetric(metric.id)}>Edit</button>
                <button className="btn btn-sm btn-outline-danger" onClick={() => UI.deletePlanningModelMetric(metric.id)}>Delete</button>
              </td></tr>
            ))}
          </tbody></ResponsiveTable>
        )}
      </Card>
    </>
  );
}

/* ---------- warehouse areas ---------- */

export function pageAreas() {
  const editing = S.areaEditId ? S.areas.find(area => area.id === S.areaEditId) : null;
  return (
    <>
      <PageHeader title="Warehouse areas" subtitle="Areas available when reporting incidents." />
      <Card><h2>{editing ? 'Update area' : 'Add area'}</h2>
        <form key={'area-form:' + (editing ? editing.id : 'new')} className="form-inline" onSubmit={ev => { ev.preventDefault(); UI.saveArea(); }}>
          <input className="form-control mr-2" id="a_name" maxLength="100" placeholder="Area name" defaultValue={editing ? editing.name : ''} style={{ minWidth: 260 }} required />
          <button className="btn btn-primary" type="submit">{icon(editing ? 'check' : 'add', 18)}{editing ? 'Update' : 'Add'}</button>
          {editing ? <button className="btn btn-outline-secondary ml-2" type="button" onClick={() => UI.cancelAreaEdit()}>Cancel</button> : null}
        </form>
      </Card>
      <Card><h2>Existing areas</h2><input className="form-control mb-3" id="a_search" placeholder="Search areas..." defaultValue={S.areaFilter} onKeyUp={() => UI.filterAreas()} /><div id="areaList" key={key('areaList')}>{renderAreaList()}</div></Card>
    </>
  );
}

export function pageLocationTypes() {
  const editing = S.locationTypeEditId ? S.locationTypes.find(type => type.id === S.locationTypeEditId) : null;
  return (
    <>
      <PageHeader title="Location Type" subtitle="Location types available when creating warehouse locations." />
      <Card><h2>{editing ? 'Update location type' : 'Add location type'}</h2>
        <form key={'location-type-form:' + (editing ? editing.id : 'new')} className="form-inline" onSubmit={ev => { ev.preventDefault(); UI.saveLocationType(); }}>
          <input className="form-control mr-2" id="lt_name" maxLength="100" placeholder="Location type" defaultValue={editing ? editing.name : ''} style={{ minWidth: 260 }} required />
          <button className="btn btn-primary" type="submit">{icon(editing ? 'check' : 'add', 18)}{editing ? 'Update' : 'Add'}</button>
          {editing ? <button className="btn btn-outline-secondary ml-2" type="button" onClick={() => UI.cancelLocationTypeEdit()}>Cancel</button> : null}
        </form>
      </Card>
      <Card><h2>Existing location types</h2>
        <input className="form-control mb-3" id="lt_search" placeholder="Search location types..." defaultValue={S.locationTypeFilter} onKeyUp={() => UI.filterLocationTypes()} />
        <div id="locationTypeList" key={key('locationTypeList')}>{renderLocationTypeList()}</div>
      </Card>
    </>
  );
}

export function pageLocations() {
  const result = S.locationImportResult;
  const editing = S.locationEditId ? S.locations.find(location => location.id === S.locationEditId) : null;
  const areaItems = S.areas.map(area => ({ value: area.name, label: area.name }));
  const locationTypeItems = S.locationTypes.map(type => ({ value: type.name, label: type.name }));
  if (editing && !S.areas.some(area => area.name === editing.area)) {
    areaItems.unshift({ value: editing.area, label: editing.area + ' (current)' });
  }
  if (editing && !S.locationTypes.some(type => type.name === editing.locationType)) {
    locationTypeItems.unshift({ value: editing.locationType, label: editing.locationType + ' (current)' });
  }
  return (
    <>
      <PageHeader title="Locations" subtitle="Add warehouse locations or upload a spreadsheet with Location Code, Location Type, and Area." />
      <Card>
        <h2>{editing ? 'Update location' : 'Add location'}</h2>
        <form key={'location-form:' + (editing ? editing.id : 'new')} onSubmit={ev => { ev.preventDefault(); UI.saveLocation(); }}>
          <div className="form-row">
            <FormField id="loc_code" label="Location Code" className="form-group col-md-4"><input className="form-control" id="loc_code" maxLength="40" defaultValue={editing ? editing.locationCode : ''} required /></FormField>
            <FormField id="loc_type" label="Location Type" className="form-group col-md-4"><Select id="loc_type" items={locationTypeItems} selected={editing ? editing.locationType : ''} blank="Select location type" required /></FormField>
            <FormField id="loc_area" label="Area" className="form-group col-md-4"><Select id="loc_area" items={areaItems} selected={editing ? editing.area : ''} blank="Select warehouse area" required /></FormField>
          </div>
          <button className="btn btn-primary" type="submit">{icon(editing ? 'check' : 'add', 18)}{editing ? 'Update location' : 'Add location'}</button>
          {editing ? <button className="btn btn-outline-secondary ml-2" type="button" onClick={() => UI.cancelLocationEdit()}>Cancel</button> : null}
        </form>
      </Card>
      <Card>
        <h2>Upload locations</h2>
        <p className="muted">Upload an .xlsx or .csv file. Columns must be in this order: Location Code, Location Type, Area.</p>
        <input id="locations_file" type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={() => UI.locationFileSelected()} />
        <button className="btn btn-outline-primary mr-2" type="button" onClick={() => UI.selectLocationFile()}>{icon('add', 18)}Upload Excel</button>
        <button className="btn btn-primary mr-2" type="button" onClick={() => UI.importLocations()}>{icon('check', 18)}Import</button>
        <button className="btn btn-outline-secondary" type="button" onClick={() => UI.locationTemplate()}>Download template</button>
        {S.locationFileName ? <div className="muted mt-2">Selected file: {S.locationFileName}</div> : null}
        {result ? <div className="mt-3" role="status">
          <p>{result.created + ' location(s) imported.'}</p>
          {result.errorCount ? <div className="alert alert-warning"><strong>{result.errorCount} row(s) could not be imported:</strong>
            {result.errorsTruncated ? <p>Showing the first {result.errors.length} errors.</p> : null}
            <ul className="mb-0">{result.errors.map((error, i) => <li key={i}>{error}</li>)}</ul></div> : null}
        </div> : null}
      </Card>
      <Card>
        <h2>Saved locations</h2>
        <input className="form-control mb-3" id="loc_search" placeholder="Search locations..." defaultValue={S.locationFilter} onKeyUp={() => UI.filterLocations()} />
        <div id="locationList" key={key('locationList')}>{renderLocationList()}</div>
      </Card>
    </>
  );
}

function renderLocationList() {
  const query = S.locationFilter.toLowerCase();
  const rows = S.locations.filter(location => !query || (location.locationCode + ' ' + location.locationType + ' ' + location.area).toLowerCase().includes(query));
  if (!rows.length) return <p className="muted">No locations found.</p>;
  const pageSize = 100, pageCount = Math.ceil(rows.length / pageSize);
  S.locationPage = Math.min(S.locationPage, pageCount - 1);
  const start = S.locationPage * pageSize, visible = rows.slice(start, start + pageSize);
  return (
    <>
      <ResponsiveTable className="table table-sm"><thead><tr><th>Location Code</th><th>Location Type</th><th>Area</th><th></th></tr></thead>
        <tbody>{visible.map(location => <tr key={location.id}><td>{location.locationCode}</td><td>{location.locationType}</td><td>{location.area}</td>
          <td className="text-nowrap text-right"><button className="btn btn-sm btn-outline-primary mr-1" type="button" onClick={() => UI.editLocation(location.id)}>{icon('edit', 16)}Update</button>
            <button className="btn btn-sm btn-outline-danger" type="button" onClick={() => UI.deleteLocation(location.id)}>{icon('del', 16)}Delete</button></td></tr>)}</tbody>
      </ResponsiveTable>
      <div className="d-flex align-items-center justify-content-between">
        <small className="muted">{'Showing ' + (start + 1) + '–' + Math.min(start + pageSize, rows.length) + ' of ' + rows.length}</small>
        <div><button className="btn btn-sm btn-outline-secondary mr-2" disabled={S.locationPage === 0} onClick={() => UI.locationPage(-1)}>Previous</button>
          <span>{(S.locationPage + 1) + ' / ' + pageCount}</span>
          <button className="btn btn-sm btn-outline-secondary ml-2" disabled={S.locationPage >= pageCount - 1} onClick={() => UI.locationPage(1)}>Next</button></div>
      </div>
    </>
  );
}

function renderAreaList() {
  const text = S.areaFilter.toLowerCase();
  const shown = S.areas.filter(a => !(text && a.name.toLowerCase().indexOf(text) < 0));
  if (!shown.length) return <p className="muted">No warehouse areas found.</p>;
  return (
    <ResponsiveTable className="table"><tbody>
      {shown.map(a => <tr key={a.id}><td>{a.name}</td><td className="text-right text-nowrap">
        <button className="btn btn-sm btn-outline-primary mr-1" type="button" onClick={() => UI.editArea(a.id)}>{icon('edit', 16)}Edit</button>
        <button className="btn btn-sm btn-outline-danger" type="button" onClick={() => UI.deleteArea(a.id)}>{icon('del', 16)}Delete</button>
      </td></tr>)}
    </tbody></ResponsiveTable>
  );
}

function renderLocationTypeList() {
  const text = S.locationTypeFilter.toLowerCase();
  const shown = S.locationTypes.filter(type => !(text && type.name.toLowerCase().indexOf(text) < 0));
  if (!shown.length) return <p className="muted">No location types found.</p>;
  return (
    <ResponsiveTable className="table"><tbody>
      {shown.map(type => <tr key={type.id}><td>{type.name}</td><td className="text-right text-nowrap">
        <button className="btn btn-sm btn-outline-primary mr-1" type="button" onClick={() => UI.editLocationType(type.id)}>{icon('edit', 16)}Edit</button>
        <button className="btn btn-sm btn-outline-danger" type="button" onClick={() => UI.deleteLocationType(type.id)}>{icon('del', 16)}Delete</button>
      </td></tr>)}
    </tbody></ResponsiveTable>
  );
}

/* ---------- attendance ---------- */

/* ---------- account / functions ---------- */

export function pagePassword() {
  return (
    <>
      <PageHeader title="Change password" subtitle="Choose a new password of at least 8 characters." /><Card><form onSubmit={ev => { ev.preventDefault(); UI.changePassword(); }}>
        <FormField id="p_cur" label="Current password"><input className="form-control" type="password" id="p_cur" /></FormField>
        <FormField id="p_new" label="New password"><input className="form-control" type="password" id="p_new" /></FormField>
        <FormField id="p_new2" label="Confirm new password"><input className="form-control" type="password" id="p_new2" /></FormField>
        <button className="btn btn-primary" type="submit">Update password</button></form></Card>
    </>
  );
}

export function pageTeamLeaderFunctions() {
  const chosen = !!S.tlLeader;
  return (
    <>
      <PageHeader title="Team Leader Functions" subtitle="Select a team leader, then record their budget head count." />
      <Card><form key={'tl-budget-form:' + S.tlFormVersion} onSubmit={ev => { ev.preventDefault(); UI.saveTlBudget(); }}>
        <FormField id="tl_leader" label="Team leader"><Select id="tl_leader" items={attendanceLeaderItems()} selected={S.tlLeader} blank="Select team leader" onChange={() => UI.tlLeaderChanged()} /></FormField>
        {chosen ? null : <p className="muted">Select a team leader to enter their head count.</p>}
        <FormField id="tl_budget" label="Budget head count"><input className="form-control" type="number" min="0" step="1" id="tl_budget" defaultValue={S.tlBudget} disabled={!chosen} /></FormField>
        <FormField id="tl_revised" label="Revised budget head count"><input className="form-control" type="number" min="0" step="1" id="tl_revised" defaultValue={S.tlRevised} disabled={!chosen} /></FormField>
        {S.tlUpdatedAt ? <p className="muted">{'Last saved ' + S.tlUpdatedAt}</p> : null}
        <button className="btn btn-primary" type="submit" disabled={!chosen}>{icon('check', 18)}{S.tlEditing ? 'Update' : 'Save'}</button>
        {S.tlEditing ? <button className="btn btn-outline-secondary ml-2" type="button" onClick={() => UI.cancelTlEdit()}>Cancel</button> : null}
      </form></Card>
      {tlBudgetTable()}
    </>
  );
}

export function pageOperatorTargets() {
  const editing = S.operatorTargets.find(target => target.id === S.operatorTargetEditId) || null;
  const locationTypeItems = S.locationTypes.map(type => ({ value: type.name, label: type.name }));
  return (
    <>
      <PageHeader title="Operator Targets" subtitle="Set movement targets per hour for each location-type route." />
      {!S.locationTypes.length ? <div className="alert alert-warning">Add location types before creating operator targets.</div> : null}
      <Card>
        <h2>{editing ? 'Update operator target' : 'Add operator target'}</h2>
        <form key={'operator-target-form:' + S.operatorTargetFormVersion} onSubmit={event => { event.preventDefault(); UI.saveOperatorTarget(); }}>
          <div className="form-row">
            <FormField id="ot_code" label="Code" className="form-group col-md-3"><input className="form-control" id="ot_code" maxLength="100" defaultValue={editing?.code || ''} required /></FormField>
            <FormField id="ot_from" label="From location type" className="form-group col-md-3"><Select id="ot_from" items={locationTypeItems} selected={editing?.fromLocationType || ''} blank="Select location type" required disabled={!S.locationTypes.length} /></FormField>
            <FormField id="ot_to" label="To location type" className="form-group col-md-3"><Select id="ot_to" items={locationTypeItems} selected={editing?.toLocationType || ''} blank="Select location type" required disabled={!S.locationTypes.length} /></FormField>
            <FormField id="ot_primary" label="Primary target / per hr LPN" className="form-group col-md-3"><input className="form-control" id="ot_primary" type="number" min="0" step="any" defaultValue={editing?.primaryTarget ?? ''} required /></FormField>
            <FormField id="ot_secondary" label="Secondary target / per hr LPN" className="form-group col-md-3"><input className="form-control" id="ot_secondary" type="number" min="0" step="any" defaultValue={editing?.secondaryTarget ?? ''} /></FormField>
          </div>
          <button className="btn btn-primary" type="submit" disabled={!S.locationTypes.length}>{icon('check', 18)}{editing ? 'Update' : 'Save'}</button>
          {editing ? <button className="btn btn-outline-secondary ml-2" type="button" onClick={() => UI.cancelOperatorTargetEdit()}>Cancel</button> : null}
        </form>
      </Card>
      <Card>
        <h2>Saved operator targets</h2>
        {S.operatorTargets.length ? (
          <ResponsiveTable className="table table-sm">
            <thead><tr><th>Code</th><th>From location type</th><th>To location type</th><th>Primary target / per hr LPN</th><th>Secondary target / per hr LPN</th><th></th></tr></thead>
            <tbody>{S.operatorTargets.map(target => (
              <tr key={target.id}>
                <td>{target.code}</td><td>{target.fromLocationType}</td><td>{target.toLocationType}</td>
                <td>{target.primaryTarget}</td><td>{target.secondaryTarget ?? ''}</td>
                <td className="text-nowrap"><button className="btn btn-sm btn-outline-primary" type="button" onClick={() => UI.editOperatorTarget(target.id)}>Edit</button></td>
              </tr>
            ))}</tbody>
          </ResponsiveTable>
        ) : <p className="muted">No operator targets saved.</p>}
      </Card>
    </>
  );
}

function tlBudgetTable() {
  return (
    <Card><h2>Saved head count budgets</h2>{S.tlList.length ? (
      <ResponsiveTable className="table table-sm"><thead><tr><th>Team leader</th><th>Budget head count</th><th>Revised budget head count</th><th>Last saved</th><th></th></tr></thead><tbody>
        {S.tlList.map((r, i) => (
          <tr key={r.leaderNumber}><td>{r.leaderName + ' (' + r.leaderNumber + ')'}</td><td>{r.budget}</td><td>{r.revised}</td><td>{r.updatedAt.substr(0, 10)}</td>
            <td className="text-nowrap"><button className="btn btn-sm btn-outline-primary mr-1" type="button" onClick={() => UI.tlEdit(i)}>Edit</button>
              <button className="btn btn-sm btn-outline-danger" type="button" onClick={() => UI.deleteTlBudget(r.leaderNumber)}>{icon('del', 16)}Delete</button></td></tr>
        ))}
      </tbody></ResponsiveTable>
    ) : <p className="muted">No budgets saved yet.</p>}</Card>
  );
}
