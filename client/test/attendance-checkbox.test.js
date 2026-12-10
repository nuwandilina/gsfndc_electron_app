import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('attendance row checkboxes are display-only and follow attendance type', async () => {
  const [page, actions] = await Promise.all([
    readFile(new URL('../src/pages/Attendance.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/actions.js', import.meta.url), 'utf8')
  ]);
  assert.match(page, /defaultChecked=\{!!employee\.status\} disabled/);
  assert.doesNotMatch(page, /att_all|attendanceCheckAll|attendanceChecked/);
  assert.match(actions, /employee\.selected = !!status/);
  assert.doesNotMatch(actions, /attendanceTimeChanged\(index\) \{\s*if \(!isManagerAccount\(S\.account\)\) return;\s*S\.attendance\[index\]\.attendanceTime = readTime\('att_' \+ index\);\s*S\.attendance\[index\]\.selected = true/);
});
