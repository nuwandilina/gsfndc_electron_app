import { useEffect, useRef, useState } from 'react';
import { rpc } from './runtime.js';
import { createInboundReceivingInputs } from './inboundReceivingPlanning.js';

export function currentPlanningDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function useNewPlanningModel() {
  const [date, setDate] = useState(currentPlanningDate);
  const [inputs, replaceInputs] = useState(createInboundReceivingInputs);
  const [record, setRecord] = useState({ version: 0, savedStages: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const dirty = useRef(false);
  const saveInFlight = useRef(false);
  const dirtyBeforeRequestEdit = useRef(false);
  const dirtyBeforeRevisedEdit = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setNotice('');
    setLoadFailed(false);
    rpc('svcGetNewPlanningModel', date).then(result => {
      if (!active) return;
      replaceInputs(result.inputs);
      setRecord(result);
      dirty.current = false;
    }).catch(error => {
      if (!active) return;
      setError(error.message || 'Could not load this planning date.');
      setLoadFailed(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date, reloadKey]);

  const setInputs = updater => {
    dirty.current = true;
    setNotice('');
    replaceInputs(updater);
  };
  const confirmDiscard = () => !dirty.current ||
    window.confirm('Discard unsaved planning changes and load the selected date?');
  const changeDate = value => {
    if (!value || value === date || saveInFlight.current || !confirmDiscard()) return false;
    setLoading(true);
    setDate(value);
    return true;
  };
  const reload = () => {
    if (saveInFlight.current || !confirmDiscard()) return false;
    setLoading(true);
    setReloadKey(value => value + 1);
    return true;
  };
  const beginRequestEdit = () => {
    dirtyBeforeRequestEdit.current = dirty.current;
    setError('');
  };
  const cancelRequestEdit = shiftKey => {
    const savedShift = record.inputs?.shifts?.[shiftKey];
    if (!savedShift) return;
    replaceInputs(current => {
      const updatedShift = { ...current.shifts[shiftKey], requested: savedShift.requested };
      if (savedShift.requestedHeadCount == null) delete updatedShift.requestedHeadCount;
      else updatedShift.requestedHeadCount = savedShift.requestedHeadCount;
      return { ...current, shifts: { ...current.shifts, [shiftKey]: updatedShift } };
    });
    dirty.current = dirtyBeforeRequestEdit.current;
    setError('');
  };
  const beginRevisedHeadCountEdit = () => {
    dirtyBeforeRevisedEdit.current = dirty.current;
    setError('');
  };
  const cancelRevisedHeadCountEdit = shiftKey => {
    const savedShift = record.inputs?.shifts?.[shiftKey];
    if (!savedShift) return;
    replaceInputs(current => ({
      ...current,
      shifts: {
        ...current.shifts,
        [shiftKey]: {
          ...current.shifts[shiftKey],
          revisedHeadCount: savedShift.revisedHeadCount
        }
      }
    }));
    dirty.current = dirtyBeforeRevisedEdit.current;
    setError('');
  };
  const saveRevisedHeadCount = async shiftKey => {
    if (saveInFlight.current || loading || loadFailed) return false;
    saveInFlight.current = true;
    setSaving(`revised-${shiftKey}`);
    setError('');
    setNotice('');
    try {
      const result = await rpc(
        'svcSaveNewPlanningModelRevisedHeadCount', date, shiftKey,
        inputs.shifts[shiftKey].revisedHeadCount, record.version
      );
      setRecord(result);
      replaceInputs(current => ({
        ...current,
        shifts: {
          ...current.shifts,
          [shiftKey]: {
            ...current.shifts[shiftKey],
            revisedHeadCount: result.inputs.shifts[shiftKey].revisedHeadCount
          }
        }
      }));
      dirty.current = dirtyBeforeRevisedEdit.current;
      setNotice(`${shiftKey.replace('shift', 'Shift ')} Revised Target Head Count saved.`);
      return true;
    } catch (error) {
      setError(error.message || 'The revised Head Count could not be saved. Your entry remains available.');
      return false;
    } finally {
      saveInFlight.current = false;
      setSaving('');
    }
  };
  const saveRequestEdit = async shiftKey => {
    if (saveInFlight.current || loading || loadFailed) return false;
    saveInFlight.current = true;
    setSaving(`edit-${shiftKey}`);
    setError('');
    setNotice('');
    try {
      const result = await rpc(
        'svcEditNewPlanningModelRequest', date, shiftKey,
        inputs.shifts[shiftKey].requested, record.version
      );
      setRecord(result);
      replaceInputs(current => {
        const savedShift = result.inputs.shifts[shiftKey];
        const updatedShift = { ...current.shifts[shiftKey], requested: savedShift.requested };
        if (savedShift.requestedHeadCount == null) delete updatedShift.requestedHeadCount;
        else updatedShift.requestedHeadCount = savedShift.requestedHeadCount;
        return { ...current, shifts: { ...current.shifts, [shiftKey]: updatedShift } };
      });
      dirty.current = dirtyBeforeRequestEdit.current;
      setNotice(`${shiftKey.replace('shift', 'Shift ')} requested values saved. Later shifts were left unchanged.`);
      return true;
    } catch (error) {
      setError(error.message || 'The request could not be saved. Your edits remain available.');
      return false;
    } finally {
      saveInFlight.current = false;
      setSaving('');
    }
  };
  const save = async stage => {
    if (saveInFlight.current || loading || loadFailed) return;
    saveInFlight.current = true;
    setSaving(stage);
    setError('');
    setNotice('');
    try {
      const result = await rpc('svcSaveNewPlanningModel', date, stage, inputs, record.version);
      replaceInputs(result.inputs);
      setRecord(result);
      dirty.current = false;
      let message = stage === 'requested'
        ? 'Actual requested saved and copied to Shift 1. The top entry row has been cleared.'
        : `${stage.replace('shift', 'Shift ')} saved${stage !== 'shift3' ? ' and the remaining values copied to the next shift' : ''}.`;
      if (result.remaining) {
        const r = result.remaining;
        message += ` Remaining: ${r.pallets} pallets, ${r.lines} lines, ${r.quantity} quantity, ${r.headCount} head count.`;
      }
      setNotice(message);
    } catch (error) {
      setError(error.message || 'Saving failed. Your entries have not been cleared.');
    } finally {
      saveInFlight.current = false;
      setSaving('');
    }
  };
  return { inputs, setInputs, date, changeDate, save, saveRequestEdit, beginRequestEdit,
    cancelRequestEdit, saveRevisedHeadCount, beginRevisedHeadCountEdit,
    cancelRevisedHeadCountEdit, reload, loading, saving, loadFailed, error, notice,
    savedStages: record.savedStages };
}
