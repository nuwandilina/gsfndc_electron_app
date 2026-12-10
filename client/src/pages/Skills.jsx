import { S } from '../lib/runtime.js';
import { UI } from '../actions.js';
import { simpleMaster } from './EmployeePageHelpers.jsx';

export function pageSkills() {
  return simpleMaster('Skill/Task master', 'Values available in the Skill/Task list on the employee form.', 'Add Skill/Task', 'sk_name', 100, () => UI.addSkill(), S.skills, id => UI.deleteSkill(id));
}
