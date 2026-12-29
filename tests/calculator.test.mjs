/**
 * # Clinical Pathway & Dosing Calculator Unit Tests
 *
 * Verifies screening thresholds, iron study branching, Ganzoni deficit
 * math, dose rounding, and input validation.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import calculator from '../calculator.js';

const {
  calculateDosePlan,
  calculateGanzoniDeficit,
  evaluatePathway,
  parseNumericInput,
} = calculator;

test('parseNumericInput handles blank, valid, and invalid strings', () => {
  assert.equal(parseNumericInput(''), null);
  assert.equal(parseNumericInput('   '), null);
  assert.equal(parseNumericInput('9.5'), 9.5);
  assert.ok(Number.isNaN(parseNumericInput('abc')));
});

test('evaluatePathway stops at screening when Hgb >= 11', () => {
  const result = evaluatePathway({ hgb: 11.2, ferritin: null, retHe: null, weight: null });
  assert.equal(result.stage, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.hgbConfirmed, false);
  assert.equal(result.banner.title, 'Screening not met');
  assert.equal(result.visible.fstep, false);
  assert.equal(result.visible.criteriaGuide, false);
});

test('evaluatePathway prompts iron studies with add-on guidance and criteria guide when Hgb < 11', () => {
  const result = evaluatePathway({ hgb: 9, ferritin: null, retHe: null, weight: null });
  assert.equal(result.stage, 2);
  assert.equal(result.stopped, false);
  assert.equal(result.hgbConfirmed, true);
  assert.equal(result.hgbSummaryText, 'Hgb 9 < 11 g/dL. Proceed with iron studies.');
  assert.equal(result.banner.title, 'Order iron studies');
  assert.match(result.banner.next, /Ferritin and Reticulocyte Count \(includes RET-He\)/);
  assert.match(result.banner.evidence, /within 24 hours/);
  assert.equal(result.visible.fstep, true);
  assert.equal(result.visible.criteriaGuide, true);
});

test('evaluatePathway meets criteria directly when Hgb < 11 and ferritin < 45', () => {
  const result = evaluatePathway({ hgb: 9.0, ferritin: 30, retHe: null, weight: null });
  assert.equal(result.stage, 3);
  assert.equal(result.stopped, false);
  assert.equal(result.banner.title, 'Iron Deficiency Criteria Met');
  assert.equal(result.visible.rstep, false);
  assert.equal(result.visible.wstep, true);
  assert.equal(result.visible.criteriaGuide, false);
});

test('evaluatePathway requires RET-He when ferritin is 45 to <800', () => {
  const awaitingRetHe = evaluatePathway({ hgb: 9.5, ferritin: 120, retHe: null, weight: null });
  assert.equal(awaitingRetHe.banner.title, 'RET-He needed');
  assert.equal(awaitingRetHe.visible.rstep, true);
  assert.equal(awaitingRetHe.visible.wstep, false);
  assert.equal(awaitingRetHe.visible.criteriaGuide, true);

  const retHeNegative = evaluatePathway({ hgb: 9.5, ferritin: 120, retHe: 32, weight: null });
  assert.equal(retHeNegative.stopped, true);
  assert.equal(retHeNegative.banner.title, 'Criteria not met');
  assert.equal(retHeNegative.visible.criteriaGuide, false);

  const retHePositive = evaluatePathway({ hgb: 9.5, ferritin: 120, retHe: 29, weight: null });
  assert.equal(retHePositive.stopped, false);
  assert.equal(retHePositive.banner.title, 'Iron Deficiency Criteria Met');
  assert.equal(retHePositive.visible.wstep, true);
  assert.equal(retHePositive.visible.criteriaGuide, false);
});

test('evaluatePathway stops when ferritin >= 800', () => {
  const result = evaluatePathway({ hgb: 9.0, ferritin: 800, retHe: 25, weight: 70 });
  assert.equal(result.stage, 2);
  assert.equal(result.stopped, true);
  assert.equal(result.banner.title, 'Criteria not met');
  assert.equal(result.visible.wstep, false);
  assert.equal(result.visible.criteriaGuide, false);
});

test('iron sucrose total rounds to the nearest 100 mg', () => {
  // 75 * (12 - 9) * 2.4 + 500 = 540 + 500 = 1040 mg
  assert.equal(calculateGanzoniDeficit(75, 9), 1040);

  const down = calculateDosePlan(1040, 300, 100);
  assert.deepEqual(down.doses, [300, 300, 300, 100]);
  assert.equal(down.given, 1000);
  assert.equal(down.left, 40);
  assert.equal(down.over, 0);

  const up = calculateDosePlan(1050, 300, 100);
  assert.deepEqual(up.doses, [300, 300, 300, 200]);
  assert.equal(up.given, 1100);
  assert.equal(up.left, 0);
  assert.equal(up.over, 50);
});

test('ferumoxytol is planned as one or two 510 mg doses', () => {
  assert.deepEqual(calculateDosePlan(764, 510, 510, 2).doses, [510]);
  assert.deepEqual(calculateDosePlan(765, 510, 510, 2).doses, [510, 510]);

  const capped = calculateDosePlan(1800, 510, 510, 2);
  assert.deepEqual(capped.doses, [510, 510]);
  assert.equal(capped.given, 1020);
  assert.equal(capped.left, 780);
});

test('evaluatePathway applies both regimens and reports them in the summary', () => {
  const full = evaluatePathway({ hgb: 9, ferritin: 30, retHe: null, weight: 75 });
  assert.equal(full.visible.dosing, true);
  assert.equal(full.stage, 4);
  assert.equal(full.dosing.deficit, 1040);
  assert.deepEqual(full.dosing.ironSucrose.doses, [300, 300, 300, 100]);
  assert.deepEqual(full.dosing.ferumoxytol.doses, [510, 510]);
  assert.match(full.dosing.summary, /Iron sucrose: 3 × 300 mg \+ 100 mg = 1,000 mg \(40 mg unreplaced\)/);
  assert.match(full.dosing.summary, /Ferumoxytol: 2 × 510 mg = 1,020 mg \(20 mg unreplaced\)/);
});

test('evaluatePathway validates out-of-range inputs', () => {
  assert.equal(
    evaluatePathway({ hgb: -1, ferritin: null, retHe: null, weight: null }).banner.title,
    'Check hemoglobin',
  );
  assert.equal(
    evaluatePathway({ hgb: 9, ferritin: 30, retHe: null, weight: 0 }).banner.title,
    'Check weight',
  );
  assert.equal(
    evaluatePathway({ hgb: 9, ferritin: 30, retHe: null, weight: 501 }).banner.title,
    'Check weight',
  );
});
