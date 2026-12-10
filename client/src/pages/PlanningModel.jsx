import React from 'react';
import { S } from '../lib/runtime.js';
import { UI } from '../actions.js';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';

function defaultWindow(metric) {
  return /holiday|absence|staffing gap|planned/i.test(metric.name) ? 'Today' : 'Previous Day';
}

function isManualPlannedMetric(metric) {
  return /planned lines|planned units|planned replenishments/i.test(metric.name);
}

function metricRows() {
  return S.planningModelData?.metrics || S.planningMetrics.map(metric => ({
    ...metric,
    window: S.planningModelWindows[metric.id] || defaultWindow(metric),
    plannedScheduled: null,
    actual: null,
    target: null,
    variance: null
  }));
}

export function pagePlanningModel() {
  const metrics = metricRows();
  const selected = new Set(S.planningModelLeaders);
  const loading = S.planningModelLoading;
  const loadedLeaders = S.planningModelData?.leaders || [];
  const filtersChanged = !S.planningModelData ||
    S.planningModelData.from !== S.planningModelFrom ||
    JSON.stringify([...loadedLeaders].sort()) !== JSON.stringify([...S.planningModelLeaders].sort());
  return (
    <>
      <PageHeader title="Inbound Planning Model" subtitle="Review planning metrics by reporting window and team leader." />
      <Card as="section" className="planning-model-controls" aria-labelledby="planning-model-controls-title">
        <h2 id="planning-model-controls-title">Control panel</h2>
        <div className="form-row">
          <FormField id="pm_from" label="From date and time" className="form-group col-md-3">
            <input className="form-control" id="pm_from" type="datetime-local" value={S.planningModelFrom} onChange={() => UI.planningModelRangeChanged()} />
          </FormField>
          <FormField id="pm_to" label="To date and time" className="form-group col-md-3">
            <input className="form-control" id="pm_to" type="datetime-local" value={S.planningModelTo} onChange={() => UI.planningModelRangeChanged()} />
          </FormField>
          <div className="form-group col-md-6">
            <label>Team leaders</label>
            <details className="planning-model-leader-dropdown">
              <summary>
                {!S.leaders.length ? 'No team leaders found' :
                  selected.size === S.leaders.length ? `All team leaders (${selected.size})` :
                    selected.size ? `${selected.size} selected` : 'Select team leaders'}
              </summary>
              {S.leaders.length ? (
                <div className="planning-model-leader-menu">
                  <div className="planning-model-leader-actions">
                    <button className="btn btn-sm btn-outline-secondary" type="button" onClick={() => UI.planningModelSelectAllLeaders(true)}>Select all</button>
                    <button className="btn btn-sm btn-outline-secondary" type="button" onClick={() => UI.planningModelSelectAllLeaders(false)}>Clear</button>
                  </div>
                  <div className="planning-model-leaders" role="group" aria-label="Select team leaders">
                    {S.leaders.map(leader => (
                      <label className="planning-model-leader" key={leader.number}>
                        <input type="checkbox" checked={selected.has(leader.number)} onChange={() => UI.planningModelToggleLeader(leader.number)} />
                        <span>{leader.name} ({leader.number})</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </details>
          </div>
        </div>
        <button className="btn btn-primary" type="button" disabled={loading} onClick={() => UI.loadPlanningModel()}>
          {loading ? 'Loading…' : 'Apply filters'}
        </button>
      </Card>
      <Card as="section">
        <h2>Planning Model Metrics</h2>
        <p className="muted planning-model-note">Metrics load from Planning Model Metrics. Holiday headcount and Daily absence planned counts come from attendance records; values without a configured data source are left blank.</p>
        {!metrics.length ? <p className="muted">No Planning Model Metrics have been added.</p> : (
          <ResponsiveTable className="table planning-model-table">
              <thead><tr><th>Metric</th><th>Reporting window</th><th>Planned (Scheduled)</th><th>Actual</th><th>Target (Budget)</th><th>Variance</th></tr></thead>
              <tbody>
                {metrics.map(metric => {
                  const values = S.planningModelManualValues[metric.id] || {};
                  const planned = isManualPlannedMetric(metric) ? values.plannedScheduled : metric.plannedScheduled;
                  const actual = values.actual ?? metric.actual ?? '';
                  const target = values.target ?? metric.target ?? '';
                  const variance = actual !== '' && planned !== '' && planned != null
                    ? Number(actual) - Number(planned)
                    : null;
                  return (
                  <tr key={metric.id}>
                    <td>{metric.name}</td>
                    <td>
                      <select className="form-control planning-model-window" aria-label={'Reporting window for ' + metric.name}
                        value={S.planningModelWindows[metric.id] || metric.window || defaultWindow(metric)}
                        onChange={event => { UI.planningModelWindowChanged(metric.id, event.target.value); UI.loadPlanningModel(); }}>
                        <option value="Today">Today</option><option value="Previous Day">Previous Day</option>
                      </select>
                    </td>
                    <td className="planning-model-number">
                      {isManualPlannedMetric(metric) ? (
                        <input className="form-control planning-model-edit-value" type="number" min="0" step="any"
                          aria-label={'Planned value for ' + metric.name}
                          value={values.plannedScheduled ?? ''}
                          onChange={event => UI.planningModelValueChanged(metric.id, 'plannedScheduled', event.target.value)} />
                      ) : metric.plannedScheduled == null ? '' : metric.plannedScheduled}
                    </td>
                    <td className="planning-model-number">
                      <input className="form-control planning-model-edit-value" type="number" min="0" step="any"
                        aria-label={'Actual value for ' + metric.name}
                        value={actual}
                        onChange={event => UI.planningModelValueChanged(metric.id, 'actual', event.target.value)} />
                    </td>
                    <td className="planning-model-number">
                      <input className="form-control planning-model-edit-value" type="number" min="0" step="any"
                        aria-label={'Target value for ' + metric.name}
                        value={target}
                        onChange={event => UI.planningModelValueChanged(metric.id, 'target', event.target.value)} />
                    </td>
                    <td className="planning-model-number">{variance ?? ''}</td>
                  </tr>
                  );
                })}
              </tbody>
          </ResponsiveTable>
        )}
        {metrics.length ? <button className="btn btn-primary mt-3" type="button" disabled={loading || filtersChanged} onClick={() => UI.savePlanningModelValues()}>Save values</button> : null}
      </Card>
    </>
  );
}
