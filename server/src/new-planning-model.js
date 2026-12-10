import {
  INBOUND_SHIFTS, calculateInboundReceiving, createInboundReceivingInputs
} from '../../client/src/lib/inboundReceivingPlanning.js';
import { appError, nowIso } from './util.js';

const fields = ['pallets', 'lines', 'quantity'];
const stages = ['requested', ...INBOUND_SHIFTS.map(shift => shift.key)];

export function validatePlanningDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) ||
      new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    throw appError('Select a valid planning date.');
  }
  return date;
}

function numeric(value, signed = false, integer = false) {
  if (!['string', 'number'].includes(typeof value) || String(value).trim() === '' ||
      !Number.isFinite(Number(value)) || Math.abs(Number(value)) > 1e9 ||
      (!signed && Number(value) < 0) || (integer && !Number.isInteger(Number(value)))) {
    throw appError('Enter valid planning values. Head count must be a whole number.');
  }
  return String(value);
}

function volumes(input, signed = false) {
  return Object.fromEntries(fields.map(field => [field, numeric(input?.[field], signed)]));
}

// Subtract decimal cell values without exposing binary floating-point residue.
function difference(left, right) {
  const decimal = value => {
    const [, sign, whole, fraction = '', exponent = '0'] =
      /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(Number(value)));
    const scale = fraction.length - Number(exponent);
    return {
      amount: BigInt(sign + whole + fraction) * (scale < 0 ? 10n ** BigInt(-scale) : 1n),
      scale: Math.max(0, scale)
    };
  };
  const a = decimal(left), b = decimal(right), scale = Math.max(a.scale, b.scale);
  const amount = a.amount * 10n ** BigInt(scale - a.scale) - b.amount * 10n ** BigInt(scale - b.scale);
  const sign = amount < 0 ? '-' : '';
  const digits = String(amount < 0 ? -amount : amount).padStart(scale + 1, '0');
  return scale ? sign + `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/\.?0+$/, '') : sign + digits;
}

export function planningRecord(row) {
  return row ? {
    date: row.planning_date,
    inputs: JSON.parse(row.inputs_json),
    initialRequested: JSON.parse(row.initial_requested_json),
    remaining: JSON.parse(row.remaining_json),
    savedStages: JSON.parse(row.saved_stages_json),
    version: Number(row.version)
  } : { inputs: createInboundReceivingInputs(), initialRequested: null, remaining: null, savedStages: [], version: 0 };
}

export function applyPlanningSave(input, stage, previous) {
  const stageIndex = stages.indexOf(stage);
  if (stageIndex < 0) throw appError('Select a valid planning row to save.');
  if (stageIndex > 0 && !previous.savedStages.includes(stages[stageIndex - 1])) {
    throw appError('Save the preceding requested or completed shift row first.');
  }
  const inputs = {
    required: volumes(input?.required),
    shifts: Object.fromEntries(INBOUND_SHIFTS.map(({ key }) => {
      const source = input?.shifts?.[key];
      const shift = {
        requested: volumes(source?.requested, true),
        actual: volumes(source?.actual),
        revisedHeadCount: numeric(source?.revisedHeadCount, false, true)
      };
      const savedShift = previous.inputs?.shifts?.[key];
      if (source?.requestedHeadCount != null && savedShift?.requestedHeadCount != null &&
          Number(source.requestedHeadCount) === Number(savedShift.requestedHeadCount) &&
          fields.every(field => Number(savedShift.requested[field]) === Number(shift.requested[field]))) {
        shift.requestedHeadCount = numeric(savedShift.requestedHeadCount, true, true);
      }
      return [key, shift];
    }))
  };
  const calculated = calculateInboundReceiving(inputs);
  let initialRequested = previous.initialRequested;
  let remaining = null;
  if (stage === 'requested') {
    initialRequested = { ...inputs.required, headCount: String(Math.ceil(calculated.requiredHeadCount)) };
    inputs.shifts.shift1.requested = { ...inputs.required };
    inputs.shifts.shift1.requestedHeadCount = initialRequested.headCount;
    inputs.required = createInboundReceivingInputs().required;
  } else {
    const shift = inputs.shifts[stage];
    const results = calculated.shifts[stage];
    const balance = Object.fromEntries(fields.map(field => [
      field, difference(shift.requested[field], shift.actual[field])
    ]));
    balance.headCount = String(results.requestedHeadCount - results.actualHeadCount);
    const next = INBOUND_SHIFTS[stageIndex];
    if (next) {
      inputs.shifts[next.key].requested = Object.fromEntries(fields.map(field => [field, balance[field]]));
      inputs.shifts[next.key].requestedHeadCount = balance.headCount;
    } else remaining = balance;
  }
  return {
    inputs, initialRequested, remaining,
    savedStages: [...previous.savedStages.filter(saved => stages.indexOf(saved) < stageIndex), stage],
    version: previous.version + 1
  };
}

export async function savePlanningRecord(store, date, stage, input, version, username) {
  validatePlanningDate(date);
  return store.transaction(async tx => {
    await tx.lock?.(`new-planning-model:${date}`);
    const previous = planningRecord(await tx.getDoc('new_planning_model', date));
    if (version !== previous.version) throw appError('This date was changed by another session. Reload the saved date before saving again.', 409);
    const result = applyPlanningSave(input, stage, previous);
    await tx.setDoc('new_planning_model', date, {
      id: date, planning_date: date,
      inputs_json: JSON.stringify(result.inputs),
      results_json: JSON.stringify(calculateInboundReceiving(result.inputs)),
      initial_requested_json: JSON.stringify(result.initialRequested),
      remaining_json: JSON.stringify(result.remaining),
      saved_stages_json: JSON.stringify(result.savedStages),
      version: String(result.version), updated_by: username, updated_at: nowIso()
    });
    return { ...result, date };
  });
}

export async function savePlanningRequestEdit(store, date, shiftKey, request, version, username) {
  validatePlanningDate(date);
  if (!INBOUND_SHIFTS.some(shift => shift.key === shiftKey)) throw appError('Select a valid shift request.');
  return store.transaction(async tx => {
    await tx.lock?.(`new-planning-model:${date}`);
    const row = await tx.getDoc('new_planning_model', date);
    const previous = planningRecord(row);
    if (version !== previous.version) throw appError('This date was changed by another session. Reload the saved date before saving again.', 409);
    const precedingStage = shiftKey === 'shift1' ? 'requested' : shiftKey === 'shift2' ? 'shift1' : 'shift2';
    if (!previous.savedStages.includes(precedingStage)) {
      throw appError('Save the preceding shift before editing this request.');
    }
    const inputs = structuredClone(previous.inputs);
    inputs.shifts[shiftKey].requested = volumes(request, true);
    delete inputs.shifts[shiftKey].requestedHeadCount;
    const results = calculateInboundReceiving(inputs);
    let remaining = previous.remaining;
    if (shiftKey === 'shift3' && previous.savedStages.includes('shift3')) {
      remaining = Object.fromEntries(fields.map(field => [
        field, difference(inputs.shifts.shift3.requested[field], inputs.shifts.shift3.actual[field])
      ]));
      remaining.headCount = String(
        results.shifts.shift3.requestedHeadCount - results.shifts.shift3.actualHeadCount
      );
    }
    const updated = {
      ...previous, inputs, remaining, version: previous.version + 1
    };
    await tx.setDoc('new_planning_model', date, {
      id: date, planning_date: date,
      inputs_json: JSON.stringify(inputs),
      results_json: JSON.stringify(results),
      initial_requested_json: JSON.stringify(updated.initialRequested),
      remaining_json: JSON.stringify(remaining),
      saved_stages_json: JSON.stringify(updated.savedStages),
      version: String(updated.version), updated_by: username, updated_at: nowIso()
    });
    return { ...updated, date };
  });
}

export async function savePlanningRevisedHeadCount(store, date, shiftKey, headCount, version, username) {
  validatePlanningDate(date);
  if (!INBOUND_SHIFTS.some(shift => shift.key === shiftKey)) throw appError('Select a valid shift.');
  const revisedHeadCount = numeric(headCount, false, true);
  return store.transaction(async tx => {
    await tx.lock?.(`new-planning-model:${date}`);
    const previous = planningRecord(await tx.getDoc('new_planning_model', date));
    if (version !== previous.version) throw appError('This date was changed by another session. Reload the saved date before saving again.', 409);
    const inputs = structuredClone(previous.inputs);
    inputs.shifts[shiftKey].revisedHeadCount = revisedHeadCount;
    const updated = { ...previous, inputs, version: previous.version + 1 };
    await tx.setDoc('new_planning_model', date, {
      id: date, planning_date: date,
      inputs_json: JSON.stringify(inputs),
      results_json: JSON.stringify(calculateInboundReceiving(inputs)),
      initial_requested_json: JSON.stringify(updated.initialRequested),
      remaining_json: JSON.stringify(updated.remaining),
      saved_stages_json: JSON.stringify(updated.savedStages),
      version: String(updated.version), updated_by: username, updated_at: nowIso()
    });
    return { ...updated, date };
  });
}
