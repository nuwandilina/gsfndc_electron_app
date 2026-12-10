// Constants and formulas transcribed from the Inbound Receiving workbook.
export const INBOUND_RECEIVING_BUDGET = Object.freeze({
  pallets: 650,
  lines: 2200,
  quantity: 100000,
  headCount: 38
});

const VOLUME_FIELDS = ['pallets', 'lines', 'quantity'];

export const INBOUND_SHIFTS = Object.freeze([
  { key: 'shift1', label: 'Shift 1' },
  { key: 'shift2', label: 'Shift 2' },
  { key: 'shift3', label: 'Shift 3' }
]);

function zeroVolumes() {
  return { pallets: '0', lines: '0', quantity: '0' };
}

export function createInboundReceivingInputs() {
  return {
    required: zeroVolumes(),
    shifts: Object.fromEntries(INBOUND_SHIFTS.map(({ key }) => [
      key,
      { requested: zeroVolumes(), actual: zeroVolumes(), revisedHeadCount: '0' }
    ]))
  };
}

export function nonNegativeNumber(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function receivingHeadCount(volumes, roundUp = false, allowNegative = false) {
  const inputs = VOLUME_FIELDS.map(field => {
    const value = volumes?.[field];
    if (!allowNegative) return nonNegativeNumber(value);
    return (typeof value === 'number' || typeof value === 'string') &&
      String(value).trim() && Number.isFinite(Number(value)) ? Number(value) : null;
  });
  if (inputs.some(value => value === null)) return null;
  // Excel F3: (C3*F2/C2)/3+(D3*F2/D2)/3+(E3*F2/E2)/3.
  const result = inputs.reduce((total, value, index) =>
    total + (value * INBOUND_RECEIVING_BUDGET.headCount / INBOUND_RECEIVING_BUDGET[VOLUME_FIELDS[index]]) / 3, 0);
  if (!Number.isFinite(result)) return null;
  // Excel F4 applies ROUNDUP(..., 0) to the same calculation.
  return roundUp ? Math.ceil(result) : result;
}

export function receivingTargets(headCount) {
  const number = nonNegativeNumber(headCount);
  if (number === null || !Number.isInteger(number)) return null;
  // A single HC value has many workload solutions. The user selected
  // budgeted proportions: scale each volume by entered HC / budgeted HC.
  const entries = VOLUME_FIELDS.map(field => [
    field, INBOUND_RECEIVING_BUDGET[field] * number / INBOUND_RECEIVING_BUDGET.headCount
  ]);
  return entries.every(([, value]) => Number.isFinite(value)) ? Object.fromEntries(entries) : null;
}

export function calculateInboundReceiving(inputs) {
  const shifts = Object.fromEntries(INBOUND_SHIFTS.map(({ key }) => {
    const shiftInputs = inputs.shifts?.[key];
    return [key, {
      requestedHeadCount: shiftInputs?.requestedHeadCount != null
        ? Number(shiftInputs.requestedHeadCount)
        : receivingHeadCount(shiftInputs?.requested, true, true),
      actualHeadCount: receivingHeadCount(shiftInputs?.actual, true),
      revisedTargets: receivingTargets(shiftInputs?.revisedHeadCount)
    }];
  }));

  return {
    requiredHeadCount: receivingHeadCount(inputs.required),
    shifts
  };
}

export function inboundReceivingChartData(inputs, results = calculateInboundReceiving(inputs)) {
  const shifts = INBOUND_SHIFTS.map(({ key, label }) => {
    const shiftInputs = inputs.shifts?.[key];
    const shiftResults = results.shifts?.[key];
    return {
      key,
      label,
      requestedVolumes: VOLUME_FIELDS.map(field => {
        const value = shiftInputs?.requested?.[field];
        return value == null || String(value).trim() === '' || !Number.isFinite(Number(value))
          ? null : Number(value);
      }),
      actualVolumes: VOLUME_FIELDS.map(field => nonNegativeNumber(shiftInputs?.actual?.[field])),
      revisedVolumes: VOLUME_FIELDS.map(field => shiftResults?.revisedTargets?.[field]),
      requestedHeadCount: shiftResults?.requestedHeadCount,
      revisedHeadCount: nonNegativeNumber(shiftInputs?.revisedHeadCount),
      actualHeadCount: shiftResults?.actualHeadCount
    };
  });
  const completeWorkloads = shifts.every(shift =>
    [...shift.requestedVolumes, ...shift.actualVolumes].every(Number.isFinite));

  const percentOfBudget = (value, field) =>
    Math.round(value / INBOUND_RECEIVING_BUDGET[field] * 1000) / 10;

  const workloadGroups = completeWorkloads ? shifts.flatMap(shift => [
    {
      label: `${shift.label} requested`,
      values: shift.requestedVolumes.map((value, index) => percentOfBudget(value, VOLUME_FIELDS[index]))
    },
    {
      label: `${shift.label} completed`,
      values: shift.actualVolumes.map((value, index) => percentOfBudget(value, VOLUME_FIELDS[index]))
    }
  ]) : null;

  const headcountGroups = shifts.every(shift =>
    Number.isFinite(shift.requestedHeadCount) && Number.isFinite(shift.revisedHeadCount))
    ? shifts.map(shift => ({
      label: shift.label,
      values: [Math.ceil(shift.requestedHeadCount), shift.revisedHeadCount]
    }))
    : null;

  return { workloadGroups, headcountGroups };
}
