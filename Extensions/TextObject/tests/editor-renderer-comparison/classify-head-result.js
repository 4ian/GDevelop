/**
 * Classify the failures of the HEAD (before the fix) editor renderer result
 * to answer the two separate questions of the review:
 *
 * 1. Did the old renderer place the normal (unrotated) scenarios of the
 *    issue correctly? -> visible-geometry checks of the "unrotated" and
 *    "wrapped" scenarios must all pass.
 * 2. Did the old renderer fail on the issue scenario (rotated text whose
 *    content grows)? -> visible-geometry checks of the "issue" and "angle"
 *    scenarios must have failures.
 *
 * Internal-contract checks (PIXI position/anchor, editor center getters) are
 * reported separately: they fail on HEAD because the contract changed, and
 * are not used to claim that the old implementation was wrong on the normal
 * scenarios.
 *
 * Usage: node classify-head-result.js
 */
const fs = require('fs');
const path = require('path');

const resultFile = path.join(__dirname, 'results', 'head-editor-result.json');
if (!fs.existsSync(resultFile)) {
  console.error(
    `Missing ${path.relative(
      __dirname,
      resultFile
    )}: run "node run.js --editor-source=head" first.`
  );
  process.exit(2);
}
const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));

// Checks that measure the visible text box (rendered box left/top/aligned
// edge, and its axis-aligned bounds in the scene after rotation), as opposed
// to internal PIXI properties.
const isVisibleGeometryCheck = (name) =>
  /( left| top| right| bottom| aligned edge| stable| grew)$/.test(name);

const groups = {
  'unrotated (normal scenes)': /^unrotated /,
  'wrapped (normal scene)': /^wrapped /,
  'issue (rotated, content grows)': /^issue/,
  'angle (rotation angles, content grows)': /^angle /,
};

const summary = {};
for (const groupName of Object.keys(groups)) {
  summary[groupName] = { failures: 0, visibleFailures: 0, names: [] };
}
for (const failure of result.failures) {
  for (const [groupName, pattern] of Object.entries(groups)) {
    if (pattern.test(failure.name)) {
      summary[groupName].failures++;
      if (isVisibleGeometryCheck(failure.name)) {
        summary[groupName].visibleFailures++;
      }
      summary[groupName].names.push(failure.name);
      break;
    }
  }
}

console.log(
  `HEAD editor renderer: ${result.checks} checks, ${result.failureCount} failures.`
);
console.log('Failure classification:');
for (const [groupName, groupSummary] of Object.entries(summary)) {
  console.log(
    `- ${groupName}: ${groupSummary.failures} failures, ` +
      `${groupSummary.visibleFailures} of them on the visible geometry.`
  );
}

const normalVisibleFailures =
  summary['unrotated (normal scenes)'].visibleFailures +
  summary['wrapped (normal scene)'].visibleFailures;
const issueVisibleFailures =
  summary['issue (rotated, content grows)'].visibleFailures +
  summary['angle (rotation angles, content grows)'].visibleFailures;

console.log('');
console.log('Interpretation:');
if (normalVisibleFailures === 0) {
  console.log(
    '- The old editor renderer places the normal (unrotated) scenarios ' +
      'correctly: no visible-geometry check fails on them.'
  );
} else {
  console.log(
    `- UNEXPECTED: ${normalVisibleFailures} visible-geometry checks fail on ` +
      'the normal (unrotated) scenarios.'
  );
}
if (issueVisibleFailures > 0) {
  console.log(
    `- The old editor renderer drifts the rotated text when its content ` +
      `grows: ${issueVisibleFailures} visible-geometry checks fail on the ` +
      'issue/angle scenarios.'
  );
} else {
  console.log(
    '- UNEXPECTED: no visible-geometry check fails on the issue scenario: ' +
      'the issue is not reproduced by the old editor renderer.'
  );
}

if (normalVisibleFailures !== 0 || issueVisibleFailures === 0) {
  process.exit(1);
}
