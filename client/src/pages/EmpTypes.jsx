import { S } from '../lib/runtime.js';
import { UI } from '../actions.js';
import { simpleMaster } from './EmployeePageHelpers.jsx';

export function pageEmpTypes() {
  return simpleMaster('Core/Agency master', 'Values available in the Core/Agency list on the employee form.', 'Add Core/Agency', 'mt_name', 40, () => UI.addEmpType(), S.empTypes, id => UI.deleteEmpType(id));
}
