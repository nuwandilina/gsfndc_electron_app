import React from 'react';
import { S } from '../lib/runtime.js';
import { datePicker } from '../lib/widgets.jsx';
import { lineChart, verticalBarChart } from '../lib/charts.jsx';
import { SpiralLoader } from '../lib/SpiralLoader.jsx';
import { UI } from '../actions.js';
import { Card, FormField, ResponsiveTable } from '../components/ui.jsx';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function formatDate(date) {
  if (!date) return '';
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function formatQuantity(value) {
  return Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatDuration(seconds) {
  const totalSeconds = Math.max(0, Math.round(seconds || 0));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export default function MovementProductivityDashboard() {
  const [selectedIdealHour, setSelectedIdealHour] = React.useState(null);
  const scannerGapScrollRef = React.useRef(null);
  const data = S.movementProductivityData;
  const filters = S.movementProductivityFilters;
  const statuses = data?.activityStatuses || [];
  const selectedStatuses = filters.activityStatuses.length ? filters.activityStatuses : statuses;
  const operators = data?.operators || [];
  const hourTotals = data?.hourTotals || [];
  const daily = data?.daily || [];
  const scannerIdealTimeByHour = data?.scannerIdealTimeByHour || [];
  const scannerIdealTimeByOperator = data?.scannerIdealTimeByOperator || [];
  const selectedIdealOperators = selectedIdealHour === null
    ? []
    : scannerIdealTimeByOperator.filter(operator => (operator.hours[selectedIdealHour]?.count || 0) > 0);
  const selectedIdealTotals = HOURS.map(hour => selectedIdealOperators.reduce((total, operator) => ({
    count: total.count + (operator.hours[hour]?.count || 0),
    seconds: total.seconds + (operator.hours[hour]?.seconds || 0)
  }), { count: 0, seconds: 0 }));

  React.useEffect(() => {
    setSelectedIdealHour(null);
  }, [S.movementProductivityDate]);
  React.useEffect(() => {
    if (selectedIdealHour === null) return;
    const container = scannerGapScrollRef.current;
    const selectedHeader = container?.querySelector(`[data-hour-index="${selectedIdealHour}"]`);
    const stickyOperatorCell = container?.querySelector('.movement-operator-cell');
    if (!container || !selectedHeader || !stickyOperatorCell) return;

    const containerLeft = container.getBoundingClientRect().left;
    const headerLeft = selectedHeader.getBoundingClientRect().left;
    const stickyWidth = stickyOperatorCell.getBoundingClientRect().width;
    container.scrollTo({
      left: Math.max(0, container.scrollLeft + headerLeft - containerLeft - stickyWidth),
      behavior: 'smooth'
    });
  }, [selectedIdealHour]);
  return <>
    <Card className="movement-productivity-filters">
      <div className="movement-filter-row movement-filter-row-five">
        <FormField id="movement_team_leader" label="Team Leaders" className="form-group movement-filter-control">
          <select id="movement_team_leader" className="form-control" value={filters.teamLeader} onChange={event => UI.movementProductivityFilterChanged('teamLeader', event.target.value)}>
            <option value="">All</option>
            {S.leaders.map(leader => <option key={leader.number} value={leader.number}>{leader.name}</option>)}
          </select>
        </FormField>
        <FormField id="movement_productivity_date_picker" label="ShiftDate" className="form-group movement-filter-control">
          {datePicker('movement_productivity_date', S.movementProductivityDate, undefined, false, date => UI.movementProductivityDateChanged(date))}
        </FormField>
        <FormField id="movement_shift_type" label="Shift Type" className="form-group movement-filter-control">
          <select id="movement_shift_type" className="form-control" value={filters.shiftType} onChange={event => UI.movementProductivityFilterChanged('shiftType', event.target.value)}>
            <option value="">All</option>
            {S.shifts.map(shift => <option key={shift.id} value={shift.name}>{shift.name}</option>)}
          </select>
        </FormField>
        <FormField label="Activity Status" className="form-group movement-filter-control">
          <details className="movement-status-filter">
            <summary>{filters.activityStatuses.length ? `${filters.activityStatuses.length} selected` : 'All statuses'}</summary>
            <div className="movement-status-options">
              {statuses.map(status => <label key={status}>
                <input
                  type="checkbox"
                  checked={selectedStatuses.includes(status)}
                  onChange={event => UI.movementProductivityStatusesChanged(
                    event.target.checked
                      ? [...selectedStatuses, status]
                      : selectedStatuses.filter(value => value !== status)
                  )}
                />
                {status}
              </label>)}
              {!statuses.length ? <span className="muted">No statuses found in this date range.</span> : null}
            </div>
          </details>
        </FormField>
        <FormField label="HOUR" className="form-group movement-filter-control">
          <div className="movement-hour-range">
            <input className="form-control" type="number" min="0" max="23" aria-label="First hour" value={filters.startHour} onChange={event => UI.movementProductivityFilterChanged('startHour', Number(event.target.value))} />
            <input className="form-control" type="number" min="0" max="23" aria-label="Last hour" value={filters.endHour} onChange={event => UI.movementProductivityFilterChanged('endHour', Number(event.target.value))} />
          </div>
        </FormField>
      </div>
      <div className="d-flex justify-content-end mt-2">
        <button className="btn btn-accent" type="button" disabled={S.movementProductivityLoading} onClick={() => UI.loadMovementProductivityDashboard(true)}>
          {S.movementProductivityLoading ? <span className="spiral-loading-button"><SpiralLoader small decorative />Loading…</span> : 'Load data'}
        </button>
      </div>
    </Card>

    {data ? <>
      <Card className="movement-productivity-matrix">
        <ResponsiveTable className="table table-sm table-striped movement-hour-matrix" wrapperClassName="movement-matrix-scroll">
            <thead>
              <tr><th className="movement-operator-cell" rowSpan="2">OperatorName</th>
                {HOURS.map(hour => <th key={hour} colSpan="2">{hour}</th>)}
                <th colSpan="2">Total</th>
              </tr>
              <tr>{HOURS.map(hour => <React.Fragment key={hour}><th>Count</th><th>Qty</th></React.Fragment>)}<th>Count</th><th>Qty</th></tr>
            </thead>
            <tbody>
              {operators.map(operator => <tr key={operator.employeeNumber}>
                <th className="movement-operator-cell" scope="row">
                  <a
                    href="#"
                    className="movement-operator-link"
                    onClick={event => {
                      event.preventDefault();
                      UI.openMovementOperatorProductivity(operator, S.movementProductivityDate);
                    }}
                  >
                    {operator.operatorName}
                  </a>
                </th>
                {operator.hours.map((hour, index) => <React.Fragment key={index}>
                  <td>{hour.count ? hour.count.toLocaleString() : ''}</td>
                  <td>{hour.qty ? formatQuantity(hour.qty) : ''}</td>
                </React.Fragment>)}
                <td><strong>{operator.totalCount.toLocaleString()}</strong></td>
                <td><strong>{formatQuantity(operator.totalQty)}</strong></td>
              </tr>)}
              {!operators.length ? <tr><td colSpan="51" className="muted">No movement records match these filters.</td></tr> : null}
            </tbody>
            <tfoot><tr>
              <th className="movement-operator-cell" scope="row">Total</th>
              {HOURS.map((hour, index) => <React.Fragment key={hour}>
                <th>{(hourTotals[index]?.count || 0).toLocaleString()}</th>
                <th>{formatQuantity(hourTotals[index]?.qty)}</th>
              </React.Fragment>)}
              <th>{operators.reduce((total, operator) => total + operator.totalCount, 0).toLocaleString()}</th>
              <th>{formatQuantity(operators.reduce((total, operator) => total + operator.totalQty, 0))}</th>
            </tr></tfoot>
        </ResponsiveTable>
      </Card>
      <div className="row productivity-chart-row">
        <div className="col-lg-6"><Card><h2>Movement Count by HOUR</h2>{lineChart(
          HOURS.map((hour, index) => ({ label: String(hour), value: hourTotals[index]?.count || 0 })),
          { min: 0, color: '#1e88e5' }
        )}</Card></div>
        <div className="col-lg-6"><Card><h2>Movement Count by ShiftDate</h2>{lineChart(
          daily.map(point => ({ label: formatDate(point.date), value: point.count })),
          { min: 0, color: '#1e88e5' }
        )}</Card></div>
      </div>
      <div className="row productivity-chart-row">
        <div className="col-12"><Card>
          <h2>Scanner Ideal Time by Hour</h2>
          <p className="muted">Total duration of red gaps over 10 minutes, grouped by start hour across all employees on the selected ShiftDate.</p>
          <p className="muted mb-1">Select a bar to see the operators and hourly gap details.</p>
          {verticalBarChart(
            HOURS.map((hour, index) => ({ label: String(hour), value: scannerIdealTimeByHour[index] || 0 })),
            {
              min: 0,
              color: '#1e88e5',
              format: formatDuration,
              selectedIndex: selectedIdealHour,
              onSelect: setSelectedIdealHour
            }
          )}
          {selectedIdealHour !== null ? <div className="scanner-gap-details">
            <h3>Red gap details for hour {selectedIdealHour}</h3>
            <ResponsiveTable ref={scannerGapScrollRef} className="table table-sm table-striped movement-hour-matrix scanner-gap-matrix" wrapperClassName="movement-matrix-scroll scanner-gap-scroll">
                <thead>
                  <tr><th className="movement-operator-cell" rowSpan="2">OperatorName</th>
                    {HOURS.map(hour => <th key={hour} data-hour-index={hour} colSpan="2" className={hour === selectedIdealHour ? 'selected-hour' : ''}>{hour}</th>)}
                    <th colSpan="2">Total</th>
                  </tr>
                  <tr>{HOURS.map(hour => <React.Fragment key={hour}>
                    <th className={hour === selectedIdealHour ? 'selected-hour' : ''}>Count</th>
                    <th className={hour === selectedIdealHour ? 'selected-hour' : ''}>Ideal Time</th>
                  </React.Fragment>)}<th>Count</th><th>Ideal Time</th></tr>
                </thead>
                <tbody>
                  {selectedIdealOperators.map(operator => <tr key={operator.employeeNumber}>
                    <th className="movement-operator-cell" scope="row">
                      <a
                        href="#"
                        className="movement-operator-link"
                        onClick={event => {
                          event.preventDefault();
                          UI.openMovementOperatorProductivity(operator, S.movementProductivityDate);
                        }}
                      >{operator.operatorName}</a>
                    </th>
                    {HOURS.map(hour => <React.Fragment key={hour}>
                      <td className={hour === selectedIdealHour ? 'selected-hour' : ''}>{operator.hours[hour]?.count || ''}</td>
                      <td className={hour === selectedIdealHour ? 'selected-hour' : ''}>{operator.hours[hour]?.seconds ? formatDuration(operator.hours[hour].seconds) : ''}</td>
                    </React.Fragment>)}
                    <td><strong>{operator.hours.reduce((sum, value) => sum + value.count, 0).toLocaleString()}</strong></td>
                    <td><strong>{formatDuration(operator.hours.reduce((sum, value) => sum + value.seconds, 0))}</strong></td>
                  </tr>)}
                  {!selectedIdealOperators.length ? <tr><td colSpan="51" className="muted">No red gaps were recorded for this hour.</td></tr> : null}
                </tbody>
                <tfoot><tr>
                  <th className="movement-operator-cell" scope="row">Total</th>
                  {selectedIdealTotals.map((total, hour) => <React.Fragment key={hour}>
                    <th className={hour === selectedIdealHour ? 'selected-hour' : ''}>{total.count || ''}</th>
                    <th className={hour === selectedIdealHour ? 'selected-hour' : ''}>{total.seconds ? formatDuration(total.seconds) : ''}</th>
                  </React.Fragment>)}
                  <th>{selectedIdealTotals.reduce((sum, total) => sum + total.count, 0).toLocaleString()}</th>
                  <th>{formatDuration(selectedIdealTotals.reduce((sum, total) => sum + total.seconds, 0))}</th>
                </tr></tfoot>
            </ResponsiveTable>
          </div> : null}
        </Card></div>
      </div>
    </> : <Card><div className="spiral-loading-state" role={S.movementProductivityLoading ? 'status' : undefined}>{S.movementProductivityLoading ? <SpiralLoader decorative /> : null}<p className="muted mb-0">{S.movementProductivityLoading ? 'Loading movement productivity…' : 'No movement productivity data is available yet.'}</p></div></Card>}
  </>;
}
