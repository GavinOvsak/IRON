/**
 * # Clinical Pathway & Dosing Calculator Unit Tests
 *
 * Verifies screening thresholds, iron study branching, Ganzoni deficit
 * math, whole-dose calculations, and input validation.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGanzoniDeficit,
  calculateWholeDosePlan,
  evaluatePathway,
  parseNumericInput,
} from '../calculator.js';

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
  assert.equal(result.banner.title, 'SCREENING TRIGGER NOT MET');
  assert.equal(result.visible.fstep, false);
});

test('evaluatePathway meets criteria directly when Hgb < 11 and ferritin < 45', () => {
  const result = evaluatePathway({ hgb: 9.0, ferritin: 30, retHe: null, weight: null });
  assert.equal(result.stage, 3);
  assert.equal(result.stopped, false);
  assert.equal(result.banner.title, 'IRON DEFICIENCY CRITERIA MET');
  assert.equal(result.visible.rstep, false);
  assert.equal(result.visible.wstep, true);
});

test('evaluatePathway requires RET-He when ferritin is 45 to <800', () => {
  const awaitingRetHe = evaluatePathway({ hgb: 9.5, ferritin: 120, retHe: null, weight: null });
  assert.equal(awaitingRetHe.banner.title, 'RET-He NEEDED');
  assert.equal(awaitingRetHe.visible.rstep, true);
  assert.equal(awaitingRetHe.visible.wstep, false);

  const retHeNegative = evaluatePathway({ hgb: 9.5, ferritin: 120, retHe: 32, weight: null });
  assert.equal(retHeNegative.stopped, true);
  assert.equal(retHeNegative.banner.title, 'CRITERIA NOT MET');

  const retHePositive = evaluatePathway({ hgb: 9.5, ferritin: 120, retHe: 29, weight: null });
  assert.equal(retHePositive.stopped, false);
  assert.equal(retHePositive.banner.title, 'IRON DEFICIENCY CRITERIA MET');
  assert.equal(retHePositive.visible.wstep, true);
});

test('evaluatePathway stops when ferritin >= 800', () => {
  const result = evaluatePathway({ hgb: 9.0, ferritin: 800, retHe: 25, weight: 70 });
  assert.equal(result.stage, 3);
  assert.equal(result.stopped, true);
  assert.equal(result.banner.title, 'CRITERIA NOT MET');
  assert.equal(result.visible.wstep, false);
});

test('Ganzoni deficit and whole-dose planning compute expected values', () => {
  // 75 * (12 - 9) * 2.4 + 500 = 540 + 500 = 1040 mg
  assert.equal(calculateGanzoniDeficit(75, 9), 1040);

  const sucrose = calculateWholeDosePlan(1040, 300);
  assert.equal(sucrose.count, 3);
  assert.equal(sucrose.given, 900);
  assert.equal(sucrose.left, 140);

  const ferumoxytol = calculateWholeDosePlan(1040, 500);
  assert.equal(ferumoxytol.count, 2);
  assert.equal(ferumoxytol.given, 1000);
  assert.equal(ferumoxytol.left, 40);

  const full = evaluatePathway({ hgb: 9, ferritin: 30, retHe: null, weight: 75 });
  assert.equal(full.visible.dosing, true);
  assert.equal(full.stage, 5);
  assert.equal(full.dosing.deficit, 1040);
  assert.equal(full.dosing.ironSucrose.count, 3);
  assert.equal(full.dosing.ferumoxytol.count, 2);
});

test('evaluatePathway validates out-of-range inputs', () => {
  assert.equal(
    evaluatePathway({ hgb: -1, ferritin: null, retHe: null, weight: null }).banner.title,
    'CHECK INPUT',
  );
  assert.equal(
    evaluatePathway({ hgb: 9, ferritin: 30, retHe: null, weight: 0 }).banner.title,
    'CHECK WEIGHT',
  );
  assert.equal(
    evaluatePathway({ hgb: 9, ferritin: 30, retHe: null, weight: 501 }).banner.title,
    'CHECK WEIGHT',
  );
});
