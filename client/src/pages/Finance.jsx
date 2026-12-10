import { S } from '../lib/runtime.js';
import { UI } from '../actions.js';
import { simpleMaster } from './EmployeePageHelpers.jsx';

export function pageFinance() {
  return simpleMaster('Finance master', 'Values available in the Finance list on the employee form.', 'Add Finance', 'fn_name', 100, () => UI.addFinance(), S.finances, id => UI.deleteFinance(id));
}
