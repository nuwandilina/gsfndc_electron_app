import React, { useState } from 'react';
import { Card, FormField, PageHeader, ResponsiveTable } from '../components/ui.jsx';
import {
  INBOUND_RECEIVING_BUDGET,
  INBOUND_SHIFTS,
  calculateInboundReceiving,
  inboundReceivingChartData,
  nonNegativeNumber
} from '../lib/inboundReceivingPlanning.js';
import { groupedColumnChart, PALETTE } from '../lib/charts.jsx';
import MaterialDatePicker from '../lib/MaterialDatePicker.jsx';
import { useNewPlanningModel } from '../lib/useNewPlanningModel.js';

const VOLUME_FIELDS = [
  { key: 'pallets', label: 'Pallets', budget: INBOUND_RECEIVING_BUDGET.pallets },
  { key: 'lines', label: 'Lines', budget: INBOUND_RECEIVING_BUDGET.lines },
  { key: 'quantity', label: 'Quantity', budget: INBOUND_RECEIVING_BUDGET.quantity }
];

function formatValue(value, digits) {
  return value == null || !Number.isFinite(value) ? '—' : value.toFixed(digits);
}

function formatRoundedUp(value) {
  return value == null || !Number.isFinite(value) ? '—' : String(Math.ceil(value));
}

function readOnlyValue(id, label, value) {
  return (
    <FormField id={id} className="form-group mb-0">
      <label className="sr-only" htmlFor={id}>{label}</label>
      <input className="form-control" id={id} type="text" value={value} readOnly aria-readonly="true" />
    </FormField>
  );
}

function getInputError(value, { integer = false, signed = false } = {}) {
  if (value === '') return 'Enter a value.';
  const number = signed && String(value).trim() && Number.isFinite(Number(value))
    ? Number(value) : nonNegativeNumber(value);
  if (number === null) return 'Enter a valid non-negative number.';
  if (integer && !Number.isInteger(number)) return 'Enter a whole number.';
  return '';
}

function PlanningIconButton({ icon, label, onClick, disabled = false }) {
  return (
    <button
      type="button"
      className="planning-icon-btn"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
        {icon === 'edit' ? (
          <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.2a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
        ) : icon === 'cancel' ? (
          <path d="m19 6.41-1.41-1.41L12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
        ) : (
          <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
        )}
      </svg>
    </button>
  );
}

export default function NewPlanningModel() {
  const { inputs, setInputs, date, changeDate, save, saveRequestEdit, beginRequestEdit,
    cancelRequestEdit, saveRevisedHeadCount, beginRevisedHeadCountEdit,
    cancelRevisedHeadCountEdit, reload, loading, saving, loadFailed,
    error: saveError, notice, savedStages } = useNewPlanningModel();
  const [editingRequest, setEditingRequest] = useState('');
  const [editingRevised, setEditingRevised] = useState('');
  const editingAnyRow = Boolean(editingRequest || editingRevised);
  const results = calculateInboundReceiving(inputs);
  const chartData = inboundReceivingChartData(inputs, results);

  const updateVolume = (group, field, value, row = 'actual') => {
    setInputs(current => {
      if (group === 'required') {
        return { ...current, required: { ...current.required, [field]: value } };
      }
      const shift = current.shifts[group];
      const updatedShift = { ...shift, [row]: { ...shift[row], [field]: value } };
      if (row === 'requested') delete updatedShift.requestedHeadCount;
      return {
        ...current,
        shifts: {
          ...current.shifts,
          [group]: updatedShift
        }
      };
    });
  };
  const updateShiftField = (shiftKey, field, value) => {
    setInputs(current => ({
      ...current,
      shifts: {
        ...current.shifts,
        [shiftKey]: { ...current.shifts[shiftKey], [field]: value }
      }
    }));
  };

  const volumeInput = (group, field, row = 'actual') => {
    const id = group === 'required'
      ? `inbound-required-${field.key}`
      : `inbound-${group}-${row === 'requested' ? 'requested-' : ''}${field.key}`;
    const groupValues = group === 'required' ? inputs.required : inputs.shifts[group][row];
    const groupLabel = group === 'required'
      ? 'Actual requested'
      : INBOUND_SHIFTS.find(shift => shift.key === group)?.label || group;
    const rowLabel = group === 'required'
      ? groupLabel
      : row === 'requested'
        ? `Actual requested for ${groupLabel}`
        : `Actual Completed in ${groupLabel}`;
    const isRequestRow = group !== 'required' && row === 'requested';
    const isEditingThisRow = isRequestRow && editingRequest === group;
    const isReadOnly = isRequestRow && !isEditingThisRow;
    const isDisabled = Boolean(editingAnyRow && !isEditingThisRow);
    const value = groupValues[field.key];
    const error = getInputError(value, { signed: row === 'requested' });
    return (
      <FormField id={id} className="form-group mb-0">
        <label className="sr-only" htmlFor={id}>{rowLabel} {field.label}</label>
        <input
          className="form-control"
          id={id}
          type="number"
          min={row === 'requested' ? undefined : '0'}
          step="any"
          inputMode="decimal"
          value={value}
          readOnly={isReadOnly}
          aria-readonly={isReadOnly ? 'true' : undefined}
          disabled={isDisabled}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help ${id}-error`}
          onChange={event => updateVolume(group, field.key, event.target.value, row)}
        />
        <small className="sr-only" id={`${id}-help`}>{row === 'requested' ? 'Requested workload volume; negative carried balances are retained.' : 'Non-negative workload volume'}</small>
        {error ? <small className="text-danger d-block" id={`${id}-error`} role="alert">{error}</small> : null}
      </FormField>
    );
  };

  return (
    <>
      <PageHeader title="New Planning Model" subtitle="Inbound Receiving" actions={
        <div className="form-group mb-0">
          <label htmlFor="inbound-planning-date_picker">Date</label>
          <MaterialDatePicker
            id="inbound-planning-date"
            value={date}
            disabled={Boolean(saving) || loading}
            className="inbound-planning-date-picker"
            onDateSelect={value => {
              const changed = changeDate(value);
              if (changed) {
                setEditingRequest('');
                setEditingRevised('');
              }
              return changed;
            }}
          />
        </div>
      } />
      {loading ? <p role="status">Loading planning data…</p> : null}
      {saveError ? <div className="alert alert-danger" role="alert">{saveError}{' '}
        <button type="button" className="btn btn-secondary" disabled={Boolean(saving) || loading}
          onClick={() => {
            if (reload()) {
              setEditingRequest('');
              setEditingRevised('');
            }
          }}>Reload saved date</button>
      </div> : null}
      {notice ? <p className="alert alert-success" role="status">{notice}</p> : null}

      <form onSubmit={event => event.preventDefault()}>
        <fieldset disabled={loading || Boolean(saving) || loadFailed} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <Card as="section" aria-label="Inbound receiving budget and actual requested">
          <ResponsiveTable className="table">
            <caption className="sr-only">Inbound receiving budget and actual requested workload</caption>
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Measure</span></th>
                <th scope="col">Pallets</th>
                <th scope="col">Lines</th>
                <th scope="col">Quantity</th>
                <th scope="col">Head Count</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Budgeted</th>
                {VOLUME_FIELDS.map(field => (
                  <td key={field.key}>
                    {readOnlyValue(`inbound-budget-${field.key}`, `Budgeted ${field.label}`, field.budget.toLocaleString())}
                  </td>
                ))}
                <td>{readOnlyValue('inbound-budget-headcount', 'Budgeted Head Count', INBOUND_RECEIVING_BUDGET.headCount)}</td>
                <td />
              </tr>
              <tr>
                <th scope="row">Actual requested</th>
                {VOLUME_FIELDS.map(field => <td key={field.key}>{volumeInput('required', field)}</td>)}
                <td>{readOnlyValue('inbound-required-headcount', 'Actual requested Head Count (calculated, rounded up)', formatRoundedUp(results.requiredHeadCount))}</td>
                <td><PlanningIconButton icon="save" label={saving === 'requested' ? 'Saving Actual requested' : 'Save Actual requested'}
                  disabled={editingAnyRow} onClick={() => save('requested')} /></td>
              </tr>
            </tbody>
          </ResponsiveTable>
        </Card>
        {INBOUND_SHIFTS.map(shift => {
          const shiftInputs = inputs.shifts[shift.key];
          const shiftResults = results.shifts[shift.key];
          const headCountId = `inbound-${shift.key}-revised-headcount`;
          const headCountError = getInputError(shiftInputs.revisedHeadCount, { integer: true });
          const isEditingRevisedThisShift = editingRevised === shift.key;
          const isRevisedInputDisabled = Boolean(editingAnyRow && !isEditingRevisedThisShift);
          return (
            <Card as="section" key={shift.key} aria-labelledby={`inbound-${shift.key}-title`}>
              <h2 id={`inbound-${shift.key}-title`}>{shift.label}</h2>
              <ResponsiveTable className="table">
                <caption className="sr-only">Revised target and completed workload for {shift.label}</caption>
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">Measure</span></th>
                    <th scope="col">Pallets</th>
                    <th scope="col">Lines</th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Head Count</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Actual requested for {shift.label}</th>
                    {VOLUME_FIELDS.map(field => <td key={field.key}>{volumeInput(shift.key, field, 'requested')}</td>)}
                    <td>{readOnlyValue(
                      `inbound-${shift.key}-requested-headcount`,
                      `Actual requested for ${shift.label} Head Count (calculated, rounded up)`,
                      formatRoundedUp(shiftResults.requestedHeadCount)
                    )}</td>
                    <td>
                      {editingRequest === shift.key ? (
                        <>
                          <PlanningIconButton icon="save" label={`Save Actual requested for ${shift.label}`}
                            onClick={async () => {
                              if (await saveRequestEdit(shift.key)) setEditingRequest('');
                            }} />
                          <PlanningIconButton icon="cancel" label={`Cancel editing Actual requested for ${shift.label}`}
                            disabled={Boolean(saving)}
                            onClick={() => { cancelRequestEdit(shift.key); setEditingRequest(''); }} />
                        </>
                      ) : (
                        <PlanningIconButton icon="edit" label={`Edit Actual requested for ${shift.label}`}
                          disabled={!savedStages.includes(shift.key === 'shift1' ? 'requested' : shift.key === 'shift2' ? 'shift1' : 'shift2') || Boolean(editingAnyRow)}
                          onClick={() => { beginRequestEdit(); setEditingRequest(shift.key); }} />
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Revised Target based on Actual Head Count</th>
                    {VOLUME_FIELDS.map(field => (
                      <td key={field.key}>
                        {readOnlyValue(
                          `inbound-${shift.key}-revised-target-${field.key}`,
                          `${shift.label} revised target ${field.label}`,
                          formatValue(shiftResults.revisedTargets?.[field.key], 2)
                        )}
                      </td>
                    ))}
                    <td>
                      <FormField id={headCountId} className="form-group mb-0">
                        <label className="sr-only" htmlFor={headCountId}>{shift.label} revised target Head Count (manual, whole number)</label>
                        <input
                          className="form-control"
                          id={headCountId}
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={shiftInputs.revisedHeadCount}
                            readOnly={!isEditingRevisedThisShift}
                            aria-readonly={!isEditingRevisedThisShift ? 'true' : undefined}
                          aria-invalid={Boolean(headCountError)}
                          aria-describedby={`${headCountId}-help ${headCountId}-error`}
                            disabled={isRevisedInputDisabled}
                           onChange={event => updateShiftField(shift.key, 'revisedHeadCount', event.target.value)}
                        />
                        <small className="sr-only" id={`${headCountId}-help`}>Enter a non-negative whole number of people.</small>
                        {headCountError ? (
                          <small className="text-danger d-block" id={`${headCountId}-error`} role="alert">{headCountError}</small>
                        ) : null}
                      </FormField>
                    </td>
                    <td>
                      {isEditingRevisedThisShift ? (
                        <>
                          <PlanningIconButton icon="save" label={`Save Revised Target Head Count for ${shift.label}`}
                            disabled={Boolean(headCountError)}
                            onClick={async () => {
                              if (await saveRevisedHeadCount(shift.key)) setEditingRevised('');
                            }} />
                          <PlanningIconButton icon="cancel" label={`Cancel editing Revised Target Head Count for ${shift.label}`}
                            disabled={Boolean(saving)}
                            onClick={() => {
                              cancelRevisedHeadCountEdit(shift.key);
                              setEditingRevised('');
                            }} />
                        </>
                      ) : (
                        <PlanningIconButton icon="edit" label={`Edit Revised Target Head Count for ${shift.label}`}
                          disabled={Boolean(editingAnyRow)}
                          onClick={() => {
                            beginRevisedHeadCountEdit();
                            setEditingRevised(shift.key);
                          }} />
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Actual Completed in {shift.label}</th>
                    {VOLUME_FIELDS.map(field => <td key={field.key}>{volumeInput(shift.key, field)}</td>)}
                    <td>{readOnlyValue(
                      `inbound-${shift.key}-actual-headcount`,
                      `Actual Completed in ${shift.label} Head Count (calculated, rounded up)`,
                      formatValue(shiftResults.actualHeadCount, 0)
                    )}</td>
                    <td><PlanningIconButton icon="save"
                      label={saving === shift.key ? `Saving Actual Completed in ${shift.label}` : `Save Actual Completed in ${shift.label}`}
                      disabled={!savedStages.includes(shift.key === 'shift1' ? 'requested' : shift.key === 'shift2' ? 'shift1' : 'shift2') || Boolean(editingAnyRow)}
                      onClick={() => save(shift.key)} /></td>
                  </tr>
                </tbody>
              </ResponsiveTable>
            </Card>
          );
        })}
        </fieldset>
      </form>
      <div className="row">
        <div className="col-lg-6">
          <Card as="section" aria-labelledby="inbound-workload-chart-title">
            <h2 id="inbound-workload-chart-title">Requested vs completed by shift</h2>
            <p className="muted">Pallets, lines, and quantity are shown as a percentage of their respective budgets.</p>
            {chartData.workloadGroups
              ? groupedColumnChart([
                  { name: 'Pallets', color: PALETTE[0] },
                  { name: 'Lines', color: PALETTE[1] },
                  { name: 'Quantity', color: PALETTE[2] }
                ], chartData.workloadGroups, { signed: true })
              : <p className="muted">Enter valid workload values and revised Head Count to display this chart.</p>}
          </Card>
        </div>
        <div className="col-lg-6">
          <Card as="section" aria-labelledby="inbound-headcount-chart-title">
            <h2 id="inbound-headcount-chart-title">Actual requested vs revised Head Count by shift</h2>
            <p className="muted">Actual requested Head Count (rounded up) compared with Revised Head Count for each shift.</p>
            {chartData.headcountGroups
              ? groupedColumnChart([
                  { name: 'Actual requested Head Count', color: PALETTE[0] },
                  { name: 'Revised Head Count', color: PALETTE[2] }
                ], chartData.headcountGroups)
              : <p className="muted">Enter valid values to display this chart.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
