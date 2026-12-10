import React from 'react';
import { S } from '../lib/runtime.js';
import { PRODUCTIVITY_HEADERS, GR_ACTIVITY_HEADERS } from '../lib/xlsx.js';
import { groupedColumnChart, pie } from '../lib/charts.jsx';
import { icon, datePicker } from '../lib/widgets.jsx';
import { SpiralLoader } from '../lib/SpiralLoader.jsx';
import { UI } from '../actions.js';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';

export function pageProductivityUpload() {
  const progress = S.productivityProgress;
  const result = S.productivityResult;
  return (
    <>
      <PageHeader title="Upload Productivity" subtitle="Import movement activity and create missing employee records from employee code and name." />
      <Card>
        <h2>Productivity data</h2>
        <p className="muted">Choose an Excel or CSV file. Its first row must use the following columns in this exact order:</p>
        <p className="small">{PRODUCTIVITY_HEADERS.join(', ')}</p>
        <input id="productivity_file" type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={() => UI.productivityFileSelected()} />
        <button className="btn btn-outline-primary mr-2" type="button" onClick={() => UI.selectProductivityFile()} disabled={!!progress}>
          {icon('add', 18)}Choose file
        </button>
        <button className="btn btn-primary" type="button" onClick={() => UI.importProductivity()} disabled={!S.productivityFile || !!progress}>
          {icon('check', 18)}{progress ? 'Uploading Productivity...' : S.productivityImportSession ? 'Resume Productivity Upload' : 'Upload Productivity'}
        </button>
        {S.productivityFileName ? <p className="muted mt-2 mb-0">Selected file: {S.productivityFileName}</p> : null}
        {progress ? <div className="mt-3" role="status">
          <div className="spiral-upload-status"><SpiralLoader small decorative /><p>{progress.phase === 'Reading file' ? 'Reading spreadsheet...' : progress.phase === 'Checking existing records' ? 'Checking existing activity records and processing the first batch...' : `Uploading ${progress.processed.toLocaleString()} of ${progress.total.toLocaleString()} rows`}</p></div>
          {progress.total ? <p className="small muted">{progress.processed.toLocaleString()} of {progress.total.toLocaleString()} rows processed ({progress.percent}%).</p> : null}
          <p className="small muted">The completion summary appears after every batch has finished.</p>
          {progress.total ? <div className="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress.percent}>
            <div className="progress-bar" style={{ width: progress.percent + '%' }}>{progress.percent}%</div>
          </div> : null}
        </div> : null}
        {!progress && S.productivityImportSession ? <p className="small text-warning mt-2 mb-0" role="status">The upload paused before the next batch was confirmed. Select Resume Productivity Upload to continue safely.</p> : null}
        {result ? <div className="mt-3" role="status">
          <p>{`${result.created.toLocaleString()} new row(s) saved; ${result.duplicates.toLocaleString()} duplicate(s) skipped; ${result.errorCount.toLocaleString()} row(s) failed. ${result.employeesCreated.toLocaleString()} employee record(s) added.`}</p>
          {result.errorCount ? <div className="alert alert-warning">
            <strong>{result.errorCount.toLocaleString()} row(s) could not be uploaded.</strong>
            {result.errorsTruncated ? <p>Showing the first {result.errors.length} errors.</p> : null}
            <ul className="mb-0">{result.errors.map((error, index) => <li key={index}>{error}</li>)}</ul>
          </div> : null}
        </div> : null}
      </Card>
      <Card>
        <h2>Search productivity data</h2>
        <p className="muted">Search and filter saved activity. Results are read-only and do not change stored records.</p>
        <form onSubmit={event => { event.preventDefault(); UI.searchProductivity(); }}>
          <div className="form-row align-items-end">
            <FormField id="productivity_search" label="Search" className="form-group col-lg-4 col-md-6">
              <div className="rep-search-wrap">
                <input id="productivity_search" className="form-control" type="search" role="combobox" aria-autocomplete="list" aria-expanded={S.productivitySuggestions.length > 0 || S.productivitySuggestionStatus === 'loading' || S.productivitySuggestionStatus === 'empty'} aria-controls="productivity_suggestions" autoComplete="off" maxLength="120" value={S.productivityQuery} placeholder="Employee, movement, location..." onChange={event => UI.productivitySearchChanged(event.target.value)} />
                {S.productivitySuggestions.length ? <div id="productivity_suggestions" className="rep-suggestions" role="listbox">
                  {S.productivitySuggestions.map(value => <button key={value} type="button" className="rep-suggestion" role="option" onClick={() => UI.productivitySuggestionChosen(value)}>{value}</button>)}
                </div> : ['loading', 'empty', 'error'].includes(S.productivitySuggestionStatus) ? <div id="productivity_suggestions" className="rep-suggestions" role="status">
                  <div className="rep-suggestion-empty">{S.productivitySuggestionStatus === 'loading' ? 'Searching productivity data…' : S.productivitySuggestionStatus === 'empty' ? 'No matching suggestions.' : 'Suggestions could not be loaded. Change your search and try again.'}</div>
                </div> : null}
              </div>
            </FormField>
            <FormField id="productivity_from_picker" label="From" className="form-group col-lg-3 col-md-6">
              {datePicker('productivity_from', S.productivityFrom, undefined, S.productivitySearchLoading, date => UI.productivitySearchDateChanged('from', date))}
            </FormField>
            <FormField id="productivity_to_picker" label="To" className="form-group col-lg-3 col-md-6">
              {datePicker('productivity_to', S.productivityTo, undefined, S.productivitySearchLoading, date => UI.productivitySearchDateChanged('to', date))}
            </FormField>
            <div className="form-group col-lg-2 col-md-6 d-flex">
              <button className="btn btn-primary mr-2" type="submit" disabled={S.productivitySearchLoading}>Search</button>
              <button className="btn btn-outline-secondary" type="button" onClick={() => UI.clearProductivitySearch()} disabled={S.productivitySearchLoading}>Clear</button>
            </div>
          </div>
        </form>
        {S.productivitySearchResult ? <div className="mt-3">
          <p className="muted">{S.productivitySearchResult.total.toLocaleString()} matching record(s).</p>
          {S.productivitySearchResult.records.length ? <ResponsiveTable className="table table-sm table-striped">
              <thead><tr>
                <th>Time</th><th>Employee number</th><th>Employee name</th><th>Movement</th><th>Movement type</th><th>Action</th>
                <th>Description</th><th>From location</th><th>To location</th><th>LPN</th><th>Qty to move</th><th>Qty moved</th>
              </tr></thead>
              <tbody>{S.productivitySearchResult.records.map(row => <tr key={row.id}>
                <td>{row.activity_time}</td><td>{row.employee_number}</td><td>{row.employee_name}</td><td>{row.movement_id}</td>
                <td>{row.movement_type}</td><td>{row.action}</td><td>{row.description}</td>
                <td>{row.from_location}</td><td>{row.to_location}</td><td>{row.lpn}</td><td>{row.qty_to_move ?? ''}</td><td>{row.qty_moved ?? ''}</td>
              </tr>)}</tbody>
          </ResponsiveTable> : <p>No productivity records match those filters.</p>}
          {S.productivitySearchResult.pageCount > 1 ? <div className="d-flex justify-content-between align-items-center mt-2">
            <small className="muted">
              {'Showing ' + (S.productivitySearchResult.page * S.productivitySearchResult.limit + 1).toLocaleString() +
                '–' + Math.min((S.productivitySearchResult.page + 1) * S.productivitySearchResult.limit, S.productivitySearchResult.total).toLocaleString() +
                ' of ' + S.productivitySearchResult.total.toLocaleString()}
            </small>
            <div>
              <button className="btn btn-sm btn-outline-secondary mr-2" type="button" disabled={S.productivitySearchLoading || S.productivitySearchResult.page === 0} onClick={() => UI.productivitySearchPage(S.productivitySearchResult.page - 1)}>Previous</button>
              <span className="small muted">{'Page ' + (S.productivitySearchResult.page + 1) + ' of ' + S.productivitySearchResult.pageCount}</span>
              <button className="btn btn-sm btn-outline-secondary ml-2" type="button" disabled={S.productivitySearchLoading || S.productivitySearchResult.page >= S.productivitySearchResult.pageCount - 1} onClick={() => UI.productivitySearchPage(S.productivitySearchResult.page + 1)}>Next</button>
            </div>
          </div> : null}
        </div> : null}
      </Card>
    </>
  );
}

export function pageGrActivityUpload() {
  const progress = S.grActivityProgress, result = S.grActivityResult, search = S.grActivitySearchResult;
  const fields = ['activity_time','activity_type','booking','product_code','product','bay','user_name','operator_name','booking_line_no','quantity_booked','quantity_received','lpn'];
  return <>
    <PageHeader title="Upload GR Activity" subtitle="Import and search Goods Received activity records." />
    <Card>
      <h2>GR Activity data</h2>
      <p className="muted">Choose an Excel or CSV file. Its first row must use these columns in this exact order:</p>
      <p className="small">{GR_ACTIVITY_HEADERS.join(', ')}</p>
      <input id="gr_activity_file" type="file" accept=".xlsx,.xls,.csv" style={{display:'none'}} onChange={() => UI.grActivityFileSelected()} />
      <button className="btn btn-outline-primary mr-2" type="button" onClick={() => UI.selectGrActivityFile()} disabled={!!progress}>{icon('add',18)}Choose file</button>
      <button className="btn btn-primary" type="button" onClick={() => UI.importGrActivity()} disabled={!S.grActivityFile || !!progress}>{icon('check',18)}{S.grActivityImportSession?'Resume GR Activity Upload':'Upload GR Activity'}</button>
      {S.grActivityFileName ? <p className="muted mt-2 mb-0">Selected file: {S.grActivityFileName}</p> : null}
      {progress ? <div className="mt-3" role="status">
        <div className="spiral-upload-status"><SpiralLoader small decorative /><p>{progress.phase === 'Reading file' ? 'Reading spreadsheet...' : progress.phase === 'Checking existing records' ? 'Checking existing activity records and processing the first batch...' : `Uploading ${progress.processed.toLocaleString()} of ${progress.total.toLocaleString()} rows`}</p></div>
        <p className="small muted">The completion summary appears after every batch has finished.</p>
        {progress.total ? <div className="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress.percent}>
          <div className="progress-bar" style={{ width: progress.percent + '%' }}>{progress.percent}%</div>
        </div> : null}
      </div> : null}
      {!progress&&S.grActivityImportSession?<p className="small text-warning mt-2 mb-0" role="status">The upload paused before the next batch was confirmed. Select Resume GR Activity Upload to continue safely.</p>:null}
      {result ? <div className="mt-3" role="status"><p>{`${result.created.toLocaleString()} new row(s) saved; ${result.duplicates.toLocaleString()} duplicate(s) skipped; ${result.errorCount.toLocaleString()} row(s) failed.`}</p>{result.errorCount ? <div className="alert alert-warning"><strong>{result.errorCount.toLocaleString()} row(s) could not be uploaded.</strong>{result.errorsTruncated ? <p>Showing the first {result.errors.length} errors.</p> : null}<ul className="mb-0">{result.errors.map((error,index)=><li key={index}>{error}</li>)}</ul></div> : null}</div> : null}
    </Card>
    <Card>
      <h2>Search GR Activity data</h2><p className="muted">Search saved activity and filter by date.</p>
      <form onSubmit={event=>{event.preventDefault();UI.searchGrActivity();}}>
        <div className="form-row align-items-end">
          <FormField id="gr_activity_search" label="Search" className="form-group col-lg-4 col-md-6"><input id="gr_activity_search" className="form-control" type="search" maxLength="120" value={S.grActivityQuery} placeholder="Booking, product, operator, LPN..." onChange={event=>UI.grActivityQueryChanged(event.target.value)} /></FormField>
          <FormField id="gr_activity_from_picker" label="From" className="form-group col-lg-3 col-md-6">{datePicker('gr_activity_from',S.grActivityFrom,undefined,S.grActivitySearchLoading,date=>UI.grActivitySearchDateChanged('from',date))}</FormField>
          <FormField id="gr_activity_to_picker" label="To" className="form-group col-lg-3 col-md-6">{datePicker('gr_activity_to',S.grActivityTo,undefined,S.grActivitySearchLoading,date=>UI.grActivitySearchDateChanged('to',date))}</FormField>
          <div className="form-group col-lg-2 col-md-6 d-flex"><button className="btn btn-primary mr-2" type="submit" disabled={S.grActivitySearchLoading}>Search</button><button className="btn btn-outline-secondary" type="button" onClick={()=>UI.clearGrActivitySearch()} disabled={S.grActivitySearchLoading}>Clear</button></div>
        </div>
      </form>
      {search ? <div className="mt-3"><p className="muted">{search.total.toLocaleString()} matching record(s).</p>{search.records.length ? <ResponsiveTable className="table table-sm table-striped"><thead><tr>{GR_ACTIVITY_HEADERS.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{search.records.map(row=><tr key={row.id}>{fields.map(field=><td key={field}>{row[field]??''}</td>)}</tr>)}</tbody></ResponsiveTable> : <p>No GR Activity records match those filters.</p>}{search.pageCount>1 ? <div className="d-flex justify-content-between align-items-center mt-2"><small className="muted">{'Showing '+(search.page*search.limit+1).toLocaleString()+'–'+Math.min((search.page+1)*search.limit,search.total).toLocaleString()+' of '+search.total.toLocaleString()}</small><div><button className="btn btn-sm btn-outline-secondary mr-2" type="button" disabled={S.grActivitySearchLoading||search.page===0} onClick={()=>UI.grActivitySearchPage(search.page-1)}>Previous</button><span className="small muted">{'Page '+(search.page+1)+' of '+search.pageCount}</span><button className="btn btn-sm btn-outline-secondary ml-2" type="button" disabled={S.grActivitySearchLoading||search.page>=search.pageCount-1} onClick={()=>UI.grActivitySearchPage(search.page+1)}>Next</button></div></div> : null}</div> : null}
    </Card>
  </>;
}

function operatorDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const totalSeconds = Math.max(0, Math.round(seconds));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainder = totalSeconds % 60;
  return hours ? `${hours}h ${minutes}m ${remainder}s` : minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

function operatorGapClass(seconds) {
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 300) return 'gap-green';
  if (seconds <= 600) return 'gap-yellow';
  return 'gap-red';
}

function operatorGapDateTime(value) {
  const match = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2})/.exec(String(value || ''));
  return match ? `${match[1]} ${match[2].padStart(5, '0')}` : value || '—';
}

function operatorMovementDateTime(value) {
  const match = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?)/.exec(String(value || ''));
  return match ? `${match[1]} ${match[2].padStart(5, '0')}` : value || '—';
}

function operatorEmployeeShift(employee) {
  const shift = String(employee?.shift || '').trim();
  const shiftTime = String(employee?.shiftTime || '').trim();
  return shift ? ` — ${shift}${shiftTime ? ` (${shiftTime})` : ''}` : shiftTime ? ` — ${shiftTime}` : '';
}

function operatorShiftHours(shiftTime) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.exec(String(shiftTime || '').trim());
  if (!match) return null;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  if (start === end) return Array.from({ length: 24 }, (_, hour) => hour);
  const duration = (end - start + 1440) % 1440;
  const hours = [], seen = new Set();
  for (let minute = 0; minute < duration; minute++) {
    const hour = Math.floor((start + minute) / 60) % 24;
    if (!seen.has(hour)) { seen.add(hour); hours.push(hour); }
  }
  return hours;
}

function operatorEmployeeHasShift(employee) {
  return Boolean(String(employee?.shift || '').trim() && operatorShiftHours(employee?.shiftTime));
}

export function pageOperatorProductivityReport(options = {}) { return operatorProductivityReport(false, options.showSearchForm !== false); }
export function pageGrActivityOperatorProductivityReport(options = {}) { return operatorProductivityReport(true, options.showSearchForm !== false); }

function operatorProductivityReport(grActivity, showSearchForm) {
  const data = grActivity ? S.grOperatorProductivityData : S.operatorProductivityData;
  const selectedEmployee = grActivity ? S.grOperatorProductivitySelectedEmployee : S.operatorProductivitySelectedEmployee;
  const query = grActivity ? S.grOperatorProductivityQuery : S.operatorProductivityQuery;
  const suggestions = grActivity ? S.grOperatorProductivitySuggestions : S.operatorProductivitySuggestions;
  const suggestionStatus = grActivity ? S.grOperatorSuggestionStatus : S.operatorSuggestionStatus;
  const loading = grActivity ? S.grOperatorProductivityLoading : S.operatorProductivityLoading;
  const fromDate = grActivity ? S.grOperatorProductivityFrom : S.operatorProductivityFrom;
  const toDate = grActivity ? S.grOperatorProductivityTo : S.operatorProductivityTo;
  const prefix = grActivity ? 'gr_operator_productivity' : 'operator_productivity';
  const dateChanged = grActivity ? UI.grOperatorProductivityDateChanged : UI.operatorProductivityDateChanged;
  const queryChanged = grActivity ? UI.grOperatorProductivityQueryChanged : UI.operatorProductivityQueryChanged;
  const chooseEmployee = grActivity ? UI.grOperatorProductivitySuggestionChosen : UI.operatorProductivitySuggestionChosen;
  const loadReport = grActivity ? UI.loadGrActivityOperatorProductivity : UI.loadOperatorProductivity;
  const exportReport = grActivity ? UI.exportGrActivityOperatorProductivityExcel : UI.exportOperatorProductivityExcel;
  const bayCounts = data?.bayCounts || [];
  const movementDurationDetailsByType = new Map();
  for (const detail of data?.movementDurationDetails || []) {
    let rows = movementDurationDetailsByType.get(detail.movement_type);
    if (!rows) movementDurationDetailsByType.set(detail.movement_type, rows = []);
    rows.push(detail);
  }
  const locationTypeCounts = new Map();
  for (const detail of data?.movementCountDetails || []) {
    const fromType = detail.from_location_type || 'Unknown';
    const toType = detail.to_location_type || 'Unknown';
    const key = `${fromType}\u0000${toType}`;
    const group = locationTypeCounts.get(key) || { fromType, toType, count: 0 };
    group.count++;
    locationTypeCounts.set(key, group);
  }
  const locationTypeRows = [...locationTypeCounts.values()]
    .sort((a, b) => a.fromType.localeCompare(b.fromType) || a.toType.localeCompare(b.toType));
  const movementDurationTotal = (data?.movementDurations || []).reduce((total, row) => total + (Number(row.count) || 0), 0);
  const locationTypeTotal = locationTypeRows.reduce((total, row) => total + row.count, 0);
  const operatorTargetHourlyRows = data?.operatorTargetHourlyRows || [];
  const hourlyTypes = data
    ? [...new Set(data.hourlyCounts.map(row => row.movement_type))]
      .sort((a, b) => {
        const order = ['Put Away', 'SHU Consolidation', 'Transfer', 'Replenishment'];
        return (order.indexOf(a) < 0 ? order.length : order.indexOf(a)) -
          (order.indexOf(b) < 0 ? order.length : order.indexOf(b)) || a.localeCompare(b);
      })
    : [];
  const gapHourGroups = [];
  const gapHourByKey = new Map();
  for (const row of data?.betweenMovementDetails || []) {
    if (!Number.isFinite(Number(row.gap_seconds)) || Number(row.gap_seconds) < 300) continue;
    const dateTime = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}):/.exec(String(row.completed_at || ''));
    const hour = dateTime ? Number(dateTime[2]) : null;
    const key = `${dateTime?.[1] || 'unknown'}-${hour ?? 'unknown'}`;
    let group = gapHourByKey.get(key);
    if (!group) {
      group = { key, hour, rows: [] };
      gapHourByKey.set(key, group);
      gapHourGroups.push(group);
    }
    group.rows.push(row);
  }
  const hourlyCountsByType = new Map((data?.hourlyCounts || []).map(row => [row.movement_type, row.hours]));
  const activeHours = Array.from({ length: 24 }, (_, hour) => hour).filter(hour =>
    hourlyTypes.some(type => (hourlyCountsByType.get(type)?.[hour] || 0) > 0)
  );
  const firstActiveHour = activeHours[0] ?? -1;
  const lastActiveHour = activeHours[activeHours.length - 1] ?? -1;
  const scheduledHours = operatorShiftHours(selectedEmployee?.shiftTime);
  const displayedHours = firstActiveHour < 0
    ? []
    : scheduledHours || Array.from({ length: lastActiveHour - firstActiveHour + 1 }, (_, offset) => firstActiveHour + offset);
  const chartPalette = ['#61A9BD', '#CED14E', '#DD83C9', '#1F74AD', '#E98E2E', '#9267C6', '#8D6C5B', '#979797'];
  const movementChartSeries = hourlyTypes.map((type, index) => ({ name: type, color: chartPalette[index % chartPalette.length] }));
  const movementChartGroups = displayedHours.map(hour => ({
    label: `${String(hour).padStart(2, '0')}:00`,
    values: hourlyTypes.map(type => hourlyCountsByType.get(type)?.[hour] || 0)
  }));
  const movementTypeTotals = hourlyTypes.map(type =>
    (hourlyCountsByType.get(type) || []).reduce((total, count) => total + (count || 0), 0)
  );
  const overallMovementTotal = movementTypeTotals.reduce((total, count) => total + count, 0);
  return (
    <>
      {!grActivity && S.operatorProductivityReturnTo === 'movementProductivity' ? (
        <button className="btn btn-outline-primary mb-2" type="button" onClick={() => UI.returnToMovementProductivity()}>
          ← Back to Movement Productivity
        </button>
      ) : null}
      <PageHeader className="d-flex justify-content-between align-items-center flex-wrap"
        title={grActivity ? 'Operator Productivity - GR Activity' : 'Operator Productivity'}
        subtitle={grActivity ? 'Unique LPN counts by hour and bay, with time between consecutive GR movements.' : 'Movement counts by hour, matched movement durations, and time between movements.'}
        actions={data && selectedEmployee ? <button className="btn btn-outline-primary mb-2" type="button" onClick={() => exportReport()}>Export Excel</button> : null} />
      {showSearchForm ? <Card className="report-search">
        <div className="form-row align-items-end">
          <FormField id={prefix + '_employee'} label="Employee name or number/code" className="form-group col-md-4">
            <div className="rep-search-wrap">
              <input id={prefix + '_employee'} className="form-control" type="search" role="combobox" aria-autocomplete="list" aria-expanded={suggestions.length > 0 || ['loading', 'empty', 'error'].includes(suggestionStatus)} aria-controls={prefix + '_suggestions'} autoComplete="off" maxLength="80" placeholder="Enter employee name, number, or code" value={query} disabled={loading} onChange={event => queryChanged(event.target.value)} />
            {suggestions.length ? <div id={prefix + '_suggestions'} className="rep-suggestions" role="listbox">
              {suggestions.map(employee => <button key={employee.number} type="button" className="rep-suggestion" role="option" onClick={() => chooseEmployee(employee)}>{employee.number}{employee.name ? ` — ${employee.name}` : ''}</button>)}
            </div> : ['loading', 'empty', 'error'].includes(suggestionStatus) ? <div id={prefix + '_suggestions'} className="rep-suggestions" role="status"><div className="rep-suggestion-empty">{suggestionStatus === 'loading' ? 'Searching employees…' : suggestionStatus === 'empty' ? 'No matching employees.' : 'Suggestions could not be loaded. Change your search and try again.'}</div></div> : null}
              {selectedEmployee && !operatorEmployeeHasShift(selectedEmployee) ? <div className="text-danger small mt-1" role="alert">This employee has no assigned shift or valid shift hours. Update their shift in Employee Update before loading the report.</div> : null}
            </div>
          </FormField>
          <FormField id={prefix + '_from_picker'} label="From" className="form-group col-md-3">
            {datePicker(prefix + '_from', fromDate, undefined, loading, date => dateChanged('from', date))}
          </FormField>
          <FormField id={prefix + '_to_picker'} label="To" className="form-group col-md-3">
            {datePicker(prefix + '_to', toDate, undefined, loading, date => dateChanged('to', date))}
          </FormField>
          <div className="form-group col-md-2">
            <button className="btn btn-primary" type="button" disabled={loading || !operatorEmployeeHasShift(selectedEmployee)} onClick={() => loadReport()}>Load report</button>
          </div>
        </div>
      </Card> : null}
      {data ? <>
        <Card>
          <h2>{grActivity ? 'Hourly GR movement count by employee' : 'Hourly movement count by employee'}</h2>
          <p className="muted"><strong>Employee:</strong> {selectedEmployee?.number}{selectedEmployee?.name ? ` — ${selectedEmployee.name}` : ''}{operatorEmployeeShift(selectedEmployee)}</p>
          <p className="muted">{grActivity ? 'Each unique LPN for this employee counts as one GR movement, assigned to the hour of its first recorded timestamp.' : 'A movement is counted once at its valid ending action: Put Away and Transfer use Part Moved, Parked, or Completed; Replenishment and SHU Consolidation use Completed. Abandoned and cancelled movements are excluded.'}</p>
          {hourlyTypes.length && displayedHours.length ? <>
            <div role="img" aria-label="Grouped column chart of hourly movement counts by movement type">
              {groupedColumnChart(movementChartSeries, movementChartGroups)}
            </div>
            <ResponsiveTable className="table table-sm table-striped">
              <thead><tr><th scope="col">Hour</th>{hourlyTypes.map(type => <th scope="col" key={type}>{type}</th>)}<th scope="col">Total</th></tr></thead>
              <tbody>{displayedHours.map(hour => {
                const nextHour = (hour + 1) % 24;
                const timeLabel = value => `${String(value).padStart(2, '0')}:00`;
                const hourTotal = hourlyTypes.reduce((total, type) => total + (hourlyCountsByType.get(type)?.[hour] || 0), 0);
                return <tr key={hour}>
                  <td>{timeLabel(hour)} - {timeLabel(nextHour)}</td>
                  {hourlyTypes.map(type => <td key={type}>{hourlyCountsByType.get(type)?.[hour] || ''}</td>)}
                  <td>{hourTotal}</td>
                </tr>;
              })}</tbody>
              <tfoot><tr><th scope="row">Total</th>{movementTypeTotals.map((total, index) => <th scope="col" key={hourlyTypes[index]}>{total}</th>)}<th scope="col">{overallMovementTotal}</th></tr></tfoot>
            </ResponsiveTable>
          </> : <p className="muted">No movement counts match this date range.</p>}
        </Card>
        {grActivity ? <Card>
          <h2>Bay-wise GR receivings</h2>
          <p className="muted"><strong>Employee:</strong> {selectedEmployee?.number}{selectedEmployee?.name ? ` — ${selectedEmployee.name}` : ''}{operatorEmployeeShift(selectedEmployee)}</p>
          <p className="muted">Unique LPN count by Bay; repeated rows for the same employee and LPN count once.</p>
          {bayCounts.length ? <div className="row align-items-start"><div className="col-lg-6"><ResponsiveTable className="table table-sm table-striped"><thead><tr><th scope="col">Bay</th><th scope="col">GR receivings</th></tr></thead><tbody>{bayCounts.map(row=><tr key={row.bay}><td>{row.bay}</td><td>{row.count.toLocaleString()}</td></tr>)}</tbody><tfoot><tr><th>Total</th><th>{bayCounts.reduce((sum,row)=>sum+row.count,0).toLocaleString()}</th></tr></tfoot></ResponsiveTable></div><div className="col-lg-6">{pie(bayCounts.map(row=>({label:row.bay,value:row.count})))}</div></div> : <p className="muted">No GR receiving records match this date range.</p>}
        </Card> : <Card>
          <h2>Movement Count by Location Type</h2>
          <p className="muted"><strong>Employee:</strong> {selectedEmployee?.number}{selectedEmployee?.name ? ` — ${selectedEmployee.name}` : ''}{operatorEmployeeShift(selectedEmployee)}</p>
          <p className="muted">Counts movements included in Movement Duration by the location types assigned to their from and to locations.</p>
          {locationTypeRows.length ? <div className="row align-items-start">
            <div className="col-lg-6">
              <ResponsiveTable className="table table-sm table-striped">
                  <thead><tr><th scope="col">From Location Type</th><th scope="col">To Location Type</th><th scope="col">Movement Count</th></tr></thead>
                  <tbody>{locationTypeRows.map(row => <tr key={`${row.fromType}\u0000${row.toType}`}>
                    <td>{row.fromType}</td><td>{row.toType}</td><td>{row.count}</td>
                  </tr>)}</tbody>
                  <tfoot><tr><th scope="row" colSpan="2">Total</th><th>{locationTypeTotal.toLocaleString()}</th></tr></tfoot>
              </ResponsiveTable>
            </div>
            <div className="col-lg-6">
              {pie(locationTypeRows.map(row => ({
                label: `${row.fromType} → ${row.toType}`,
                value: row.count
              })))}
            </div>
          </div> : <p className="muted">No matched movement details are available to group by location type.</p>}
        </Card>}
        <Card>
          <h2>Movement Duration</h2>
          <p className="muted"><strong>Employee:</strong> {selectedEmployee?.number}{selectedEmployee?.name ? ` — ${selectedEmployee.name}` : ''}{operatorEmployeeShift(selectedEmployee)}</p>
          <p className="muted">{grActivity ? 'Each interval starts at the first timestamp for one unique LPN and ends at the first timestamp for the next unique LPN for the same employee. The last LPN has no interval.' : 'Put Away, Replenishment, and Transfer use the time from MovementStarted to the applicable ending action. SHU Consolidation uses the gap between consecutive MovementCompleted actions for each employee.'}</p>
          {data.movementDurations.length ? <ResponsiveTable className="table table-sm operator-duration-table"><thead><tr><th>Movement type</th><th>Movements</th><th>Average duration</th></tr></thead>
              <tbody>{data.movementDurations.map(row => {
                const details = movementDurationDetailsByType.get(row.movement_type) || [];
                return <tr key={`${row.employee_number}-${row.movement_type}`}>
                  <td>
                    <details>
                      <summary>{row.movement_type}</summary>
                      {details.length ? <ResponsiveTable className="table table-sm operator-duration-detail-table mb-0" wrapperClassName="mt-2">
                          <thead><tr><th scope="col">{grActivity ? 'Unique LPN' : 'Movement'}</th><th scope="col">Start time</th><th scope="col">End time</th><th scope="col">Time between</th>{grActivity ? null : <><th scope="col">From location</th><th scope="col">To location</th><th scope="col">LPN</th><th scope="col">Qty moved</th></>}</tr></thead>
                          <tbody>{details.map((detail, index) => <tr key={`${detail.movement_id}-${detail.start_at}-${detail.end_at}-${index}`}>
                            <td>{detail.movement_id || '—'}</td>
                            <td>{operatorMovementDateTime(detail.start_at)}</td>
                            <td>{operatorMovementDateTime(detail.end_at)}</td>
                            <td>{operatorDuration(detail.duration_seconds)}</td>
                            {grActivity ? null : <><td>{detail.from_location || '—'}</td><td>{detail.to_location || '—'}</td><td>{detail.lpn || '—'}</td><td>{detail.qty_moved ?? '—'}</td></>}
                          </tr>)}</tbody>
                      </ResponsiveTable> : <p className="small muted mt-2 mb-0">No movement details are available.</p>}
                    </details>
                  </td>
                  <td>{row.count.toLocaleString()}</td>
                  <td>{operatorDuration(row.average_seconds)}</td>
                </tr>;
              })}</tbody>
              <tfoot><tr><th scope="row">Total</th><th>{movementDurationTotal.toLocaleString()}</th><th aria-label="No duration total" /></tr></tfoot>
          </ResponsiveTable> : <p className="muted">No matched movement start/end pairs match this date range.</p>}
        </Card>
        {!grActivity ? <Card>
          <h2>Operator Target by Hour</h2>
          <p className="muted">Each route uses its saved primary target. Achieved target is the movement count for the matching From/To location types and hour. Green means the count exceeded the target; red means it did not.</p>
          {operatorTargetHourlyRows.length ? <ResponsiveTable className="table table-sm table-striped">
              <thead><tr><th scope="col">Hour</th><th scope="col">From → To location type</th><th scope="col">Proposed target</th><th scope="col">Achieved target</th></tr></thead>
              <tbody>{operatorTargetHourlyRows.map((row, index) => <tr key={`${row.hour}-${row.code}`}>
                <td>{index > 0 && operatorTargetHourlyRows[index - 1].hour === row.hour ? '' : `${String(row.hour).padStart(2, '0')}:00 - ${String((row.hour + 1) % 24).padStart(2, '0')}:00`}</td>
                <td>{row.fromLocationType} → {row.toLocationType}</td>
                <td>{Number(row.proposedTarget).toLocaleString()}</td>
                <td className={row.achieved ? 'gap-green' : 'gap-red'} aria-label={row.achieved ? 'Target achieved' : 'Target not achieved'}>{Number(row.achievedTarget).toLocaleString()}</td>
              </tr>)}</tbody>
          </ResponsiveTable> : <p className="muted">No saved operator targets are available for this report.</p>}
        </Card> : null}
        <Card>
          <h2>Ideal time between movements</h2>
          <p className="muted"><strong>Employee:</strong> {selectedEmployee?.number}{selectedEmployee?.name ? ` — ${selectedEmployee.name}` : ''}{operatorEmployeeShift(selectedEmployee)}</p>
          <p className="muted">{grActivity ? 'Showing yellow and red intervals of 5 minutes or longer, grouped by the hour the interval starts.' : 'Showing yellow and red gaps only: 5 minutes or longer. Rows are grouped by the hour the gap starts.'}</p>
          {gapHourGroups.length ? <ResponsiveTable className="table table-sm table-striped"><thead><tr>
              <th scope="col">Hour</th><th scope="colgroup" colSpan="2">{grActivity ? 'GR Movement Start / End' : 'Scanner Ideal Between'}</th><th scope="col">{grActivity ? 'Interval' : 'Time'}</th>
            </tr></thead>
              <tbody>{gapHourGroups.map(group => <React.Fragment key={group.key}>
                {group.rows.map((row, index) => <tr key={`${row.completed_at}-${row.next_at}-${row.next_movement_id}-${index}`}>
                  <td>{index === 0 && group.hour !== null ? `${String(group.hour).padStart(2, '0')}:00 - ${String((group.hour + 1) % 24).padStart(2, '0')}:00` : ''}</td>
                  <td>{operatorGapDateTime(row.completed_at)}</td><td>{operatorGapDateTime(row.next_at)}</td>
                  <td className={operatorGapClass(row.gap_seconds)}>{operatorDuration(row.gap_seconds)}</td>
                </tr>)}
              </React.Fragment>)}</tbody>
          </ResponsiveTable> : <p className="muted">No yellow or red movement gaps match this date range.</p>}
        </Card>
      </> : !showSearchForm ? <Card><p className="muted mb-0">No report data is loaded. Open Reports, select an employee and date range, and load the {grActivity ? 'GR Activity' : 'Operator Productivity'} report.</p></Card> : null}
    </>
  );
}
