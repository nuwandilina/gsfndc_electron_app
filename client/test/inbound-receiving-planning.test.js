import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INBOUND_RECEIVING_BUDGET, createInboundReceivingInputs,
  nonNegativeNumber, receivingHeadCount, receivingTargets, calculateInboundReceiving,
  inboundReceivingChartData
} from '../src/lib/inboundReceivingPlanning.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !== ${expected}`);

const workbookInputs = () => ({
  required: { pallets: '500', lines: '1000', quantity: '50000' },
  shifts: {
    shift1: {
      requested: { pallets: '500', lines: '1500', quantity: '85000' },
      actual: { pallets: '428', lines: '1000', quantity: '80000' },
      revisedHeadCount: '32'
    },
    shift2: {
      requested: { pallets: '400', lines: '1300', quantity: '75000' },
      actual: { pallets: '300', lines: '1100', quantity: '70000' },
      revisedHeadCount: '20'
    },
    shift3: {
      requested: { pallets: '650', lines: '2200', quantity: '100000' },
      actual: { pallets: '650', lines: '2200', quantity: '100000' },
      revisedHeadCount: '38'
    }
  }
});

test('editable inputs start at zero', () => {
  assert.deepEqual(createInboundReceivingInputs(), {
    required: { pallets: '0', lines: '0', quantity: '0' },
    shifts: {
      shift1: { requested: { pallets: '0', lines: '0', quantity: '0' }, actual: { pallets: '0', lines: '0', quantity: '0' }, revisedHeadCount: '0' },
      shift2: { requested: { pallets: '0', lines: '0', quantity: '0' }, actual: { pallets: '0', lines: '0', quantity: '0' }, revisedHeadCount: '0' },
      shift3: { requested: { pallets: '0', lines: '0', quantity: '0' }, actual: { pallets: '0', lines: '0', quantity: '0' }, revisedHeadCount: '0' }
    }
  });
});

test('forward HC calculation matches the workbook cached results and ROUNDUP formula', () => {
  const inputs = workbookInputs();
  const result = calculateInboundReceiving(inputs);
  close(result.requiredHeadCount, 21.834498834498834);
  assert.equal(result.shifts.shift1.requestedHeadCount, 30);
  assert.equal(result.shifts.shift1.actualHeadCount, 25);
  close(receivingHeadCount(inputs.shifts.shift1.actual), (428 * 38 / 650) / 3 + (1000 * 38 / 2200) / 3 + (80000 * 38 / 100000) / 3);
});

test('each volume has equal weighting in HC, and budgeted workload requires 38 people', () => {
  const { headCount, ...volumes } = INBOUND_RECEIVING_BUDGET;
  assert.equal(receivingHeadCount(volumes), headCount);
  assert.equal(receivingHeadCount(volumes, true), headCount);
  close(receivingHeadCount({ pallets: 650, lines: 0, quantity: 0 }), 38 / 3);
  close(receivingHeadCount({ pallets: 0, lines: 2200, quantity: 0 }), 38 / 3);
  close(receivingHeadCount({ pallets: 0, lines: 0, quantity: 100000 }), 38 / 3);
});

test('revised targets use the user-selected budgeted proportions', () => {
  assert.deepEqual(receivingTargets('38'), { pallets: 650, lines: 2200, quantity: 100000 });
  assert.deepEqual(receivingTargets(19), { pallets: 325, lines: 1100, quantity: 50000 });
  const targets = receivingTargets(32);
  close(targets.pallets, 650 * 32 / 38);
  close(targets.lines, 2200 * 32 / 38);
  close(targets.quantity, 100000 * 32 / 38);
  close(receivingHeadCount(targets), 32);
  assert.deepEqual(calculateInboundReceiving(workbookInputs()).shifts.shift1.revisedTargets, targets);
});

test('chart data includes each shift in table order', () => {
  const inputs = workbookInputs();
  const charts = inboundReceivingChartData(inputs);
  assert.deepEqual(charts.workloadGroups.map(group => group.label), [
    'Shift 1 requested', 'Shift 1 completed',
    'Shift 2 requested', 'Shift 2 completed',
    'Shift 3 requested', 'Shift 3 completed'
  ]);
  assert.deepEqual(charts.workloadGroups[0].values, [76.9, 68.2, 85]);
  assert.deepEqual(charts.workloadGroups[1].values, [65.8, 45.5, 80]);
  assert.deepEqual(charts.workloadGroups[2].values, [61.5, 59.1, 75]);
  assert.deepEqual(charts.workloadGroups[3].values, [46.2, 50, 70]);
  assert.deepEqual(charts.workloadGroups[4].values, [100, 100, 100]);
  assert.deepEqual(charts.workloadGroups[5].values, [100, 100, 100]);
  assert.deepEqual(charts.headcountGroups, [
    { label: 'Shift 1', values: [30, 32] },
    { label: 'Shift 2', values: [25, 20] },
    { label: 'Shift 3', values: [38, 38] }
  ]);
});

test('charts withhold incomplete data instead of displaying blanks as zero', () => {
  const inputs = createInboundReceivingInputs();
  inputs.shifts.shift1.requested.lines = '';
  const charts = inboundReceivingChartData(inputs);
  assert.equal(charts.workloadGroups, null);
  assert.equal(charts.headcountGroups, null);
});

test('zero is valid while missing, negative, invalid, or overflowing inputs do not produce misleading totals', () => {
  assert.equal(receivingHeadCount({ pallets: 0, lines: '0', quantity: 0 }, true), 0);
  assert.deepEqual(receivingTargets(0), { pallets: 0, lines: 0, quantity: 0 });
  for (const value of ['', ' ', null, undefined, -1, '-3', 'abc', Infinity, NaN, true]) {
    assert.equal(nonNegativeNumber(value), null);
    assert.equal(receivingHeadCount({ pallets: value, lines: 1, quantity: 1 }), null);
    assert.equal(receivingTargets(value), null);
  }
  assert.equal(receivingTargets(1.5), null);
  assert.equal(receivingHeadCount({ pallets: Number.MAX_VALUE, lines: 1, quantity: 1 }), null);
});

test('input drafts are independent and calculations do not mutate them', () => {
  const first = createInboundReceivingInputs();
  const second = createInboundReceivingInputs();
  const before = structuredClone(first);
  calculateInboundReceiving(first);
  assert.deepEqual(first, before);
  first.shifts.shift1.requested.pallets = '200';
  assert.equal(second.shifts.shift1.requested.pallets, '0');
});
