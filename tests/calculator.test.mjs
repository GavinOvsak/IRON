/**
 * # Clinical Pathway & Dosing Calculator Unit Tests
 *
 * Verifies screening thresholds, iron study branching, Ganzoni deficit
 * math, whole-dose calculations, and input validation.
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

test('Ganzoni deficit and partial last-dose planning compute expected values', () => {
  // 75 * (12 - 9) * 2.4 + 500 = 540 + 500 = 1040 mg
  assert.equal(calculateGanzoniDeficit(75, 9), 1040);

  // Iron sucrose: max 300 mg, 20 mg increments -> 3 x 300 + 1 x 140 = 1040 mg (0 left)
  const sucrose = calculateDosePlan(1040, 300, 20);
  assert.equal(sucrose.fullCount, 3);
  assert.equal(sucrose.partialDose, 140);
  assert.equal(sucrose.totalDoses, 4);
  assert.deepEqual(sucrose.doses, [300, 300, 300, 140]);
  assert.equal(sucrose.given, 1040);
  assert.equal(sucrose.left, 0);

  // Ferumoxytol: max 510 mg, 30 mg increments -> 2 x 510 = 1020 mg (20 mg < 30 mg increment, left unreplaced)
  const ferumoxytol = calculateDosePlan(1040, 510, 30);
  assert.equal(ferumoxytol.fullCount, 2);
  assert.equal(ferumoxytol.partialDose, 0);
  assert.equal(ferumoxytol.totalDoses, 2);
  assert.deepEqual(ferumoxytol.doses, [510, 510]);
  assert.equal(ferumoxytol.given, 1020);
  assert.equal(ferumoxytol.left, 20);

  // Ferumoxytol with partial last dose: 1100 mg -> 2 x 510 (1020) + 1 x 60 = 1080 mg (20 left)
  const ferumoxytolPartial = calculateDosePlan(1100, 510, 30);
  assert.equal(ferumoxytolPartial.fullCount, 2);
  assert.equal(ferumoxytolPartial.partialDose, 60);
  assert.equal(ferumoxytolPartial.totalDoses, 3);
  assert.deepEqual(ferumoxytolPartial.doses, [510, 510, 60]);
  assert.equal(ferumoxytolPartial.given, 1080);
  assert.equal(ferumoxytolPartial.left, 20);

  const full = evaluatePathway({ hgb: 9, ferritin: 30, retHe: null, weight: 75 });
  assert.equal(full.visible.dosing, true);
  assert.equal(full.stage, 4);
  assert.equal(full.dosing.deficit, 1040);
  assert.equal(full.dosing.ironSucrose.fullCount, 3);
  assert.equal(full.dosing.ironSucrose.partialDose, 140);
  assert.equal(full.dosing.ironSucrose.totalDoses, 4);
  assert.equal(full.dosing.ferumoxytol.fullCount, 2);
  assert.equal(full.dosing.ferumoxytol.partialDose, 0);
  assert.equal(full.dosing.ferumoxytol.totalDoses, 2);
});

test('calculateDosePlan handles partial-only and sub-increment deficits', () => {
  const partialOnly = calculateDosePlan(250, 300, 20);
  assert.equal(partialOnly.fullCount, 0);
  assert.equal(partialOnly.partialDose, 240);
  assert.equal(partialOnly.totalDoses, 1);
  assert.equal(partialOnly.given, 240);
  assert.equal(partialOnly.left, 10);

  const subIncrement = calculateDosePlan(15, 300, 20);
  assert.equal(subIncrement.fullCount, 0);
  assert.equal(subIncrement.partialDose, 0);
  assert.equal(subIncrement.totalDoses, 0);
  assert.equal(subIncrement.given, 0);
  assert.equal(subIncrement.left, 15);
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
