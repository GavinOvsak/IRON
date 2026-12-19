/**
 * # Iron Deficiency & IV Iron Clinical Pathway Calculator
 *
 * Pure clinical pathway evaluation, Ganzoni iron deficit calculation, and
 * whole-dose planning helpers, plus DOM binding for the interactive calculator UI.
 */

export const STAGE_NAMES = Object.freeze([
  'Screening',
  'Iron studies',
  'Assessment',
  'Dose planning',
]);

export const REGIMENS = Object.freeze({
  ironSucrose: Object.freeze({ prefix: 's', label: 'Iron sucrose', doseMg: 300 }),
  ferumoxytol: Object.freeze({ prefix: 'f', label: 'Ferumoxytol', doseMg: 500 }),
});

/**
 * Format a numeric value with up to 1 decimal place in `en-US` locale.
 *
 * @param {number} value - Number to format.
 * @returns {string} Formatted numeric string.
 */
export function formatNumber(value) {
  return value.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

/**
 * Validate that a parsed numeric input is finite and within `[0, max]`.
 *
 * @param {number | null} value - Parsed numeric value or `null`.
 * @param {number} max - Inclusive upper bound.
 * @returns {boolean} `true` when valid.
 */
export function isValidValue(value, max) {
  return value !== null && Number.isFinite(value) && value >= 0 && value <= max;
}

/**
 * Parse a raw string input into a number or `null` if blank.
 *
 * @param {string} raw - Raw input string.
 * @returns {number | null} Parsed number, `NaN` if non-numeric, or `null` if empty.
 */
export function parseNumericInput(raw) {
  return raw.trim() === '' ? null : Number(raw);
}

/**
 * Calculate the Ganzoni iron deficit (mg) using target Hgb 12 g/dL and
 * 500 mg iron stores constant, rounded to 1 decimal place.
 *
 * Formula: `weightKg * (12 - hgb) * 2.4 + 500`
 *
 * @param {number} weightKg - Patient weight in kilograms.
 * @param {number} hgb - Hemoglobin in g/dL.
 * @returns {number} Estimated iron deficit in milligrams.
 */
export function calculateGanzoniDeficit(weightKg, hgb) {
  return Math.round((weightKg * (12 - hgb) * 2.4 + 500) * 10) / 10;
}

/**
 * Calculate whole-dose replacement counts without exceeding the estimated deficit.
 *
 * @param {number} totalDeficitMg - Total estimated iron deficit in mg.
 * @param {number} doseSizeMg - Single whole-dose size in mg (e.g., 300 or 500).
 * @returns {{ count: number, given: number, left: number, size: number, pct: number }} Whole-dose plan.
 */
export function calculateWholeDosePlan(totalDeficitMg, doseSizeMg) {
  const count = Math.floor((totalDeficitMg + 1e-9) / doseSizeMg);
  const given = count * doseSizeMg;
  const left = Math.max(0, Math.round((totalDeficitMg - given) * 10) / 10);
  const pct = totalDeficitMg > 0 ? Math.min(100, (100 * given) / totalDeficitMg) : 0;
  return { count, given, left, size: doseSizeMg, pct };
}

/**
 * Evaluate the complete clinical pathway state from raw patient lab values.
 *
 * @param {{ hgb: number | null, ferritin: number | null, retHe: number | null, weight: number | null }} values - Patient inputs.
 * @returns {{
 *   visible: { fstep: boolean, rstep: boolean, wstep: boolean, dosing: boolean },
 *   stage: number,
 *   stopped: boolean,
 *   banner: { title: string, next: string, evidence: string, kind: string },
 *   dosing: null | {
 *     deficit: number,
 *     ironSucrose: ReturnType<typeof calculateWholeDosePlan>,
 *     ferumoxytol: ReturnType<typeof calculateWholeDosePlan>,
 *     summary: string
 *   }
 * }} Evaluated pathway state ready for rendering.
 */
export function evaluatePathway({ hgb, ferritin, retHe, weight }) {
  const visible = { fstep: false, rstep: false, wstep: false, dosing: false };

  if (hgb === null) {
    return {
      visible,
      stage: 1,
      stopped: false,
      banner: {
        title: 'AWAITING HEMOGLOBIN',
        next: 'Next: Enter hemoglobin.',
        evidence: '',
        kind: '',
      },
      dosing: null,
    };
  }

  if (!isValidValue(hgb, 25)) {
    return {
      visible,
      stage: 1,
      stopped: false,
      banner: {
        title: 'CHECK INPUT',
        next: 'Enter Hgb from 0 to 25 g/dL.',
        evidence: '',
        kind: 'warn',
      },
      dosing: null,
    };
  }

  if (hgb >= 11) {
    return {
      visible,
      stage: 1,
      stopped: true,
      banner: {
        title: 'SCREENING TRIGGER NOT MET',
        next: 'Hgb is not below 11. No further testing is prompted by this pathway.',
        evidence: `Hgb ${formatNumber(hgb)} ≥ 11 g/dL.`,
        kind: 'neutral',
      },
      dosing: null,
    };
  }

  visible.fstep = true;

  if (ferritin === null) {
    return {
      visible,
      stage: 2,
      stopped: false,
      banner: {
        title: 'IRON STUDIES NEEDED',
        next: 'Next: Obtain ferritin and reticulocyte testing with RET-He; enter ferritin first.',
        evidence: `Hgb ${formatNumber(hgb)} < 11 g/dL.`,
        kind: 'warn',
      },
      dosing: null,
    };
  }

  if (!isValidValue(ferritin, 100000)) {
    return {
      visible,
      stage: 2,
      stopped: false,
      banner: {
        title: 'CHECK FERRITIN',
        next: 'Enter a valid nonnegative ferritin.',
        evidence: '',
        kind: 'warn',
      },
      dosing: null,
    };
  }

  let evidence = '';
  if (ferritin < 45) {
    evidence = `Hgb ${formatNumber(hgb)} < 11; ferritin ${formatNumber(ferritin)} < 45 ng/mL. RET-He not required to establish this criterion.`;
  } else if (ferritin >= 800) {
    return {
      visible,
      stage: 3,
      stopped: true,
      banner: {
        title: 'CRITERIA NOT MET',
        next: 'Next: Evaluate other causes of anemia using local guidance.',
        evidence: `Ferritin ${formatNumber(ferritin)} ≥ 800 ng/mL.`,
        kind: 'neutral',
      },
      dosing: null,
    };
  } else {
    visible.rstep = true;

    if (retHe === null) {
      return {
        visible,
        stage: 2,
        stopped: false,
        banner: {
          title: 'RET-He NEEDED',
          next: 'Next: Enter RET-He from the reticulocyte panel.',
          evidence: `Ferritin ${formatNumber(ferritin)} is ≥ 45 and < 800 ng/mL.`,
          kind: 'warn',
        },
        dosing: null,
      };
    }

    if (!isValidValue(retHe, 100)) {
      return {
        visible,
        stage: 2,
        stopped: false,
        banner: {
          title: 'CHECK RET-He',
          next: 'Enter a valid nonnegative RET-He.',
          evidence: '',
          kind: 'warn',
        },
        dosing: null,
      };
    }

    if (retHe >= 32) {
      return {
        visible,
        stage: 3,
        stopped: true,
        banner: {
          title: 'CRITERIA NOT MET',
          next: 'Next: Evaluate other causes of anemia using local guidance.',
          evidence: `Ferritin ${formatNumber(ferritin)} < 800 but RET-He ${formatNumber(retHe)} ≥ 32 pg.`,
          kind: 'neutral',
        },
        dosing: null,
      };
    }

    evidence = `Hgb ${formatNumber(hgb)} < 11; ferritin ${formatNumber(ferritin)} < 800 and RET-He ${formatNumber(retHe)} < 32 pg.`;
  }

  visible.wstep = true;

  if (weight === null) {
    return {
      visible,
      stage: 3,
      stopped: false,
      banner: {
        title: 'IRON DEFICIENCY CRITERIA MET',
        next: 'Next: Enter weight to estimate the iron deficit.',
        evidence,
        kind: 'good',
      },
      dosing: null,
    };
  }

  if (!isValidValue(weight, 500) || weight === 0) {
    return {
      visible,
      stage: 3,
      stopped: false,
      banner: {
        title: 'CHECK WEIGHT',
        next: 'Enter a weight greater than 0 and no more than 500 kg.',
        evidence,
        kind: 'warn',
      },
      dosing: null,
    };
  }

  const deficit = calculateGanzoniDeficit(weight, hgb);
  const ironSucrose = calculateWholeDosePlan(deficit, REGIMENS.ironSucrose.doseMg);
  const ferumoxytol = calculateWholeDosePlan(deficit, REGIMENS.ferumoxytol.doseMg);
  visible.dosing = true;

  const summary = [
    'Institutional iron deficiency pathway (draft, not an order)',
    `Hgb: ${formatNumber(hgb)} g/dL; ferritin: ${formatNumber(ferritin)} ng/mL${ferritin >= 45 ? `; RET-He: ${formatNumber(retHe)} pg` : ''}. Criteria met.`,
    `Weight: ${formatNumber(weight)} kg. Ganzoni iron deficit: ${formatNumber(deficit)} mg (target Hgb 12; stores constant 500 mg).`,
    `Iron sucrose planning: ${ironSucrose.count} × 300 mg = ${formatNumber(ironSucrose.given)} mg; ${formatNumber(ironSucrose.left)} mg below deficit.`,
    `Ferumoxytol planning: ${ferumoxytol.count} × 500 mg = ${formatNumber(ferumoxytol.given)} mg; ${formatNumber(ferumoxytol.left)} mg below deficit.`,
    'Confirm indication, practical administration, product labeling, and pharmacy approval.',
  ].join('\n');

  return {
    visible,
    stage: 5,
    stopped: false,
    banner: {
      title: 'IRON DEFICIENCY CRITERIA MET',
      next: 'Next: Review whole-dose replacement options and confirm regimen with the treating team and pharmacy.',
      evidence,
      kind: 'good',
    },
    dosing: { deficit, ironSucrose, ferumoxytol, summary },
  };
}

/**
 * Render a single regimen's whole-dose plan into its DOM card.
 *
 * @param {Document} doc - Document instance.
 * @param {ReturnType<typeof calculateWholeDosePlan>} plan - Calculated whole-dose plan.
 * @param {string} prefix - Element ID prefix (`'s'` or `'f'`).
 */
function renderDoseCard(doc, plan, prefix) {
  const byId = (id) => doc.getElementById(id);
  byId(`${prefix}count`).textContent = `${plan.count} whole dose${plan.count === 1 ? '' : 's'}`;

  const list = byId(`${prefix}list`);
  list.replaceChildren();
  const li = doc.createElement('li');
  li.textContent = plan.count
    ? `${plan.count} × ${plan.size} mg`
    : 'No whole dose fits within deficit';
  list.append(li);

  byId(`${prefix}total`).textContent = `${formatNumber(plan.given)} mg planned`;
  byId(`${prefix}bar`).style.width = `${plan.pct}%`;
  byId(`${prefix}remain`).textContent = `${formatNumber(plan.left)} mg below calculated deficit`;
}

/**
 * Attach event listeners and render the interactive calculator in the browser DOM.
 *
 * @param {Document} [doc=document] - Document containing the calculator markup.
 */
export function initCalculator(doc = document) {
  const byId = (id) => doc.getElementById(id);
  const inputIds = ['h', 'f', 'r', 'w'];
  let timer;

  function render() {
    const state = evaluatePathway({
      hgb: parseNumericInput(byId('h').value),
      ferritin: parseNumericInput(byId('f').value),
      retHe: parseNumericInput(byId('r').value),
      weight: parseNumericInput(byId('w').value),
    });

    for (const [id, isVisible] of Object.entries(state.visible)) {
      byId(id).hidden = !isVisible;
    }

    for (let i = 1; i <= STAGE_NAMES.length; i += 1) {
      const chip = byId(`p${i}`);
      const statusClass =
        i < state.stage ? 'done' : i === state.stage ? (state.stopped ? 'stopped' : 'active') : '';
      const prefix = i < state.stage ? '✓ ' : i === state.stage && state.stopped ? '✕ ' : '';
      chip.className = `pill ${statusClass}`.trim();
      chip.textContent = `${prefix}${STAGE_NAMES[i - 1]}`;
    }

    byId('title').textContent = state.banner.title;
    byId('next').textContent = state.banner.next;
    byId('evidence').textContent = state.banner.evidence;
    byId('banner').className = `banner ${state.banner.kind}`.trim();
    byId('reason').textContent =
      state.banner.evidence || 'Enter laboratory results to see the reasoning.';

    if (state.dosing) {
      byId('deficit').textContent = `${formatNumber(state.dosing.deficit)} mg`;
      renderDoseCard(doc, state.dosing.ironSucrose, REGIMENS.ironSucrose.prefix);
      renderDoseCard(doc, state.dosing.ferumoxytol, REGIMENS.ferumoxytol.prefix);
    }
  }

  for (const id of inputIds) {
    byId(id).addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(render, 800);
    });
    byId(id).addEventListener('change', () => {
      clearTimeout(timer);
      render();
    });
  }

  byId('reset').addEventListener('click', () => {
    clearTimeout(timer);
    for (const id of inputIds) {
      byId(id).value = '';
    }
    render();
    byId('h').focus();
  });

  render();
}
