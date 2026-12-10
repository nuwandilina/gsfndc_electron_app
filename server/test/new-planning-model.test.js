import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../src/store/memory.js';
import { createApp } from '../src/server.js';
import * as services from '../src/services.js';
import { applyPlanningSave, planningRecord, savePlanningRecord, validatePlanningDate } from '../src/new-planning-model.js';
import { calculateInboundReceiving, createInboundReceivingInputs } from '../../client/src/lib/inboundReceivingPlanning.js';

test('dated planning persists exact input values, clears entry only on success, and carries all four cells across shifts', async () => {
  const store = new MemoryStore();
  const inputs = createInboundReceivingInputs();
  inputs.required = { pallets: '650.00', lines: '2200', quantity: '100000' };
  const untouched = structuredClone(inputs);
  const first = await savePlanningRecord(store, '2026-11-05', 'requested', inputs, 0, 'ADMIN');
  assert.deepEqual(inputs, untouched);
  assert.deepEqual(first.inputs.required, createInboundReceivingInputs().required);
  assert.deepEqual(first.inputs.shifts.shift1.requested, untouched.required);
  assert.equal(first.inputs.shifts.shift1.requestedHeadCount, '38');
  assert.equal(first.initialRequested.pallets, '650.00');
  assert.deepEqual(planningRecord(await store.getDoc('new_planning_model', '2026-11-05')).inputs, first.inputs);

  first.inputs.shifts.shift1.actual = { pallets: '100', lines: '500', quantity: '25000' };
  first.inputs.shifts.shift1.revisedHeadCount = '25';
  const shift1 = await savePlanningRecord(store, '2026-11-05', 'shift1', first.inputs, 1, 'ADMIN');
  assert.deepEqual(shift1.inputs.shifts.shift2.requested, { pallets: '550', lines: '1700', quantity: '75000' });
  const completed1HC = calculateInboundReceiving(first.inputs).shifts.shift1.actualHeadCount;
  assert.equal(shift1.inputs.shifts.shift2.requestedHeadCount, String(38 - completed1HC));
  assert.equal(calculateInboundReceiving(shift1.inputs).shifts.shift2.requestedHeadCount, 38 - completed1HC);
  assert.equal(shift1.inputs.shifts.shift1.revisedHeadCount, '25');
  shift1.inputs.shifts.shift2.actual = { pallets: '200', lines: '600', quantity: '30000' };
  const shift2 = await savePlanningRecord(store, '2026-11-05', 'shift2', shift1.inputs, 2, 'ADMIN');
  assert.deepEqual(shift2.inputs.shifts.shift3.requested, { pallets: '350', lines: '1100', quantity: '45000' });
  shift2.inputs.shifts.shift3.actual = { pallets: '400', lines: '1000', quantity: '45000' };
  const last = await savePlanningRecord(store, '2026-11-05', 'shift3', shift2.inputs, 3, 'ADMIN');
  assert.deepEqual({ ...last.remaining, headCount: undefined }, { pallets: '-50', lines: '100', quantity: '0', headCount: undefined });
  const row = await store.getDoc('new_planning_model', '2026-11-05');
  assert.deepEqual(JSON.parse(row.remaining_json), last.remaining);
  assert.deepEqual(JSON.parse(row.inputs_json), last.inputs);
  assert.deepEqual(last.savedStages, ['requested', 'shift1', 'shift2', 'shift3']);
  assert.equal(await store.getDoc('new_planning_model', '2026-11-06'), null);
  const nextDate = await savePlanningRecord(store, '2026-11-06', 'requested', untouched, 0, 'ADMIN');
  assert.equal(nextDate.version, 1);
  assert.equal(planningRecord(await store.getDoc('new_planning_model', '2026-11-05')).version, 4);
  await assert.rejects(savePlanningRecord(store, '2026-11-05', 'shift3', last.inputs, 2, 'ADMIN'), error => error.code === 409);
  assert.equal(planningRecord(await store.getDoc('new_planning_model', '2026-11-05')).version, 4);
});

test('planning validates dates, save order and invalid inputs without modifying the draft', () => {
  for (const date of ['2026-02-30', '', '05/11/2026', null, '2026-13-05']) {
    assert.throws(() => validatePlanningDate(date));
  }
  const previous = planningRecord(null);
  const inputs = createInboundReceivingInputs();
  assert.throws(() => applyPlanningSave(inputs, 'shift1', previous));
  assert.throws(() => applyPlanningSave(inputs, 'unknown', previous));
  for (const value of ['', '-1', 'NaN', 'Infinity', null, true]) {
    const invalid = structuredClone(inputs);
    invalid.required.lines = value;
    assert.throws(() => applyPlanningSave(invalid, 'requested', previous));
  }
  const first = applyPlanningSave(inputs, 'requested', previous);
  const saved = { ...first, savedStages: ['requested', 'shift1', 'shift2', 'shift3'] };
  assert.deepEqual(applyPlanningSave(inputs, 'requested', saved).savedStages, ['requested']);
  assert.deepEqual(applyPlanningSave(first.inputs, 'shift1', saved).savedStages, ['requested', 'shift1']);
  const decimalInputs = createInboundReceivingInputs();
  decimalInputs.required = { pallets: '0.3', lines: '1', quantity: '1' };
  const decimalFirst = applyPlanningSave(decimalInputs, 'requested', previous);
  decimalFirst.inputs.shifts.shift1.actual.pallets = '0.1';
  const carried = applyPlanningSave(decimalFirst.inputs, 'shift1', decimalFirst);
  assert.equal(carried.inputs.shifts.shift2.requested.pallets, '0.2');
});

test('planning RPCs require authentication and manager permissions and reload by selected date', async t => {
  const app = await createApp({ storeMode: 'memory', iterations: 1000 });
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/rpc/`;
  const call = async (name, args = [], token) => {
    const response = await fetch(base + name, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ args })
    });
    return { status: response.status, body: await response.json() };
  };
  assert.equal((await call('svcGetNewPlanningModel', ['2026-11-05'])).status, 401);
  const registration = await services.svcRegister({
    username: 'PLAN-ADMIN', employeeNumber: 'PLAN-ADMIN', employeeName: 'Admin',
    telephone: '1', email: 'planning@example.com', password: 'password1'
  });
  const token = registration.token;
  const initial = await call('svcGetNewPlanningModel', ['2026-11-05'], token);
  assert.equal(initial.status, 200);
  assert.equal(initial.body.result.version, 0);
  const draft = initial.body.result.inputs;
  draft.required = { pallets: '500', lines: '1000', quantity: '50000' };
  const save = await call('svcSaveNewPlanningModel', ['2026-11-05', 'requested', draft, 0], token);
  assert.equal(save.status, 200);
  assert.deepEqual(save.body.result.inputs.shifts.shift1.requested, draft.required);
  const revisedHC = await call('svcSaveNewPlanningModelRevisedHeadCount', [
    '2026-11-05', 'shift2', '17', 1
  ], token);
  assert.equal(revisedHC.status, 200);
  assert.equal(revisedHC.body.result.inputs.shifts.shift2.revisedHeadCount, '17');
  assert.deepEqual(revisedHC.body.result.savedStages, ['requested']);
  assert.deepEqual(revisedHC.body.result.initialRequested, save.body.result.initialRequested);
  assert.equal((await call('svcSaveNewPlanningModelRevisedHeadCount', [
    '2026-11-05', 'shift2', '17.5', 2
  ], token)).status, 400);
  const loaded = await call('svcGetNewPlanningModel', ['2026-11-05'], token);
  assert.deepEqual(loaded.body.result.inputs, revisedHC.body.result.inputs);
  const shift1Save = await call('svcSaveNewPlanningModel', ['2026-11-05', 'shift1', loaded.body.result.inputs, 2], token);
  assert.equal(shift1Save.status, 200);
  const shift2Save = await call('svcSaveNewPlanningModel', ['2026-11-05', 'shift2', shift1Save.body.result.inputs, 3], token);
  assert.equal(shift2Save.status, 200);
  const laterShiftRequests = {
    shift2: structuredClone(shift2Save.body.result.inputs.shifts.shift2.requested),
    shift3: structuredClone(shift2Save.body.result.inputs.shifts.shift3.requested)
  };
  const editedRequest = await call('svcEditNewPlanningModelRequest', [
    '2026-11-05', 'shift1', { pallets: '200', lines: '700', quantity: '30000' }, 4
  ], token);
  assert.equal(editedRequest.status, 200);
  assert.deepEqual(editedRequest.body.result.inputs.shifts.shift1.requested, {
    pallets: '200', lines: '700', quantity: '30000'
  });
  assert.deepEqual(editedRequest.body.result.inputs.shifts.shift2.requested, laterShiftRequests.shift2);
  assert.deepEqual(editedRequest.body.result.inputs.shifts.shift3.requested, laterShiftRequests.shift3);
  assert.deepEqual(editedRequest.body.result.savedStages, ['requested', 'shift1', 'shift2']);
  assert.equal((await call('svcSaveNewPlanningModel', ['2026-11-05', 'requested', draft, 0], token)).status, 409);
  assert.equal((await call('svcGetNewPlanningModel', ['2026-11-06'], token)).body.result.version, 0);
  await services.svcCreateEmployee(registration.account, {
    username: 'PLAN-NORMAL', employeeNumber: 'PLAN-NORMAL', employeeName: 'Normal',
    telephone: '2', contactEmail: 'normalplanning@example.com', role: 'NORMAL_USER', password: 'password1'
  });
  const normal = await services.svcLogin('PLAN-NORMAL', 'password1', false);
  assert.equal((await call('svcGetNewPlanningModel', ['2026-11-05'], normal.token)).status, 403);
  assert.equal((await call('svcSaveNewPlanningModel', ['2026-11-05', 'requested', draft, 1], normal.token)).status, 403);
  assert.equal((await call('svcEditNewPlanningModelRequest', [
    '2026-11-05', 'shift1', { pallets: '1', lines: '1', quantity: '1' }, 5
  ], normal.token)).status, 403);
  assert.equal((await call('svcSaveNewPlanningModelRevisedHeadCount', [
    '2026-11-05', 'shift1', '20', 5
  ], normal.token)).status, 403);
});
