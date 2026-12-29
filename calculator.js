/**
 * # Iron Deficiency & IV Iron Clinical Pathway Calculator
 *
 * Pure clinical pathway evaluation, Ganzoni iron deficit calculation, and
 * dose planning helpers, plus DOM binding for the interactive calculator UI.
 */

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.IronCalculator = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const STAGE_NAMES = Object.freeze([
    'Anemia Screening',
    'Iron studies',
    'Iron therapy',
  ]);

  const REGIMENS = Object.freeze({
    ironSucrose: Object.freeze({
      prefix: 's',
      label: 'Iron sucrose',
      maxDoseMg: 300,
      incrementMg: 100,
    }),
    ferumoxytol: Object.freeze({
      prefix: 'f',
      label: 'Ferumoxytol',
      maxDoseMg: 510,
      incrementMg: 510,
      maxDoses: 2,
    }),
  });

  /**
   * Format a numeric value with up to 1 decimal place in `en-US` locale.
   *
   * @param {number} value - Number to format.
   * @returns {string} Formatted numeric string.
   */
  function formatNumber(value) {
    return value.toLocaleString('en-US', { maximumFractionDigits: 1 });
  }

  /**
   * Validate that a parsed numeric input is finite and within `[0, max]`.
   *
   * @param {number | null} value - Parsed numeric value or `null`.
   * @param {number} max - Inclusive upper bound.
   * @returns {boolean} `true` when valid.
   */
  function isValidValue(value, max) {
    return value !== null && Number.isFinite(value) && value >= 0 && value <= max;
  }

  /**
   * Parse a raw string input into a number or `null` if blank.
   *
   * @param {string} raw - Raw input string.
   * @returns {number | null} Parsed number, `NaN` if non-numeric, or `null` if empty.
   */
  function parseNumericInput(raw) {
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
  function calculateGanzoniDeficit(weightKg, hgb) {
    return Math.round((weightKg * (12 - hgb) * 2.4 + 500) * 10) / 10;
  }

  /**
   * Calculate a dose replacement plan. The deficit is rounded to the nearest
   * `incrementMg` (halves round up), optionally capped at `maxDoses` full doses,
   * then split into full doses of `maxDoseMg` plus one smaller last dose.
   * The planned total can be slightly above or below the deficit.
   *
   * @param {number} totalDeficitMg - Total estimated iron deficit in mg.
   * @param {number} maxDoseMg - Maximum single-dose size in mg (e.g., 300 or 510).
   * @param {number} incrementMg - Orderable step for the total dose (e.g., 100 or 510).
   * @param {number} [maxDoses=Infinity] - Maximum number of doses in the series.
   * @returns {{
   *   fullCount: number,
   *   partialDose: number,
   *   totalDoses: number,
   *   doses: number[],
   *   given: number,
   *   left: number,
   *   over: number,
   *   maxDoseMg: number,
   *   incrementMg: number
   * }} Calculated dose plan.
   */
  function calculateDosePlan(totalDeficitMg, maxDoseMg, incrementMg, maxDoses = Infinity) {
    const rounded = Math.round(totalDeficitMg / incrementMg) * incrementMg;
    const given = Math.min(rounded, maxDoseMg * maxDoses);
    const fullCount = Math.floor(given / maxDoseMg);
    const partialDose = given - fullCount * maxDoseMg;
    const doses = Array.from({ length: fullCount }, () => maxDoseMg);
    if (partialDose > 0) doses.push(partialDose);
    const totalDoses = doses.length;
    const difference = Math.round((totalDeficitMg - given) * 10) / 10;
    const left = Math.max(0, difference);
    const over = Math.max(0, -difference);
    return { fullCount, partialDose, totalDoses, doses, given, left, over, maxDoseMg, incrementMg };
  }

  /**
   * Format a compact dose breakdown (e.g., `3 × 300 mg + 140 mg`).
   *
   * @param {ReturnType<typeof calculateDosePlan>} plan - Calculated dose plan.
   * @returns {string} Compact regimen breakdown.
   */
  function formatDoseBreakdown(plan) {
    const parts = [];
    if (plan.fullCount > 0) parts.push(`${plan.fullCount} × ${plan.maxDoseMg} mg`);
    if (plan.partialDose > 0) {
      parts.push(plan.fullCount > 0 ? `${plan.partialDose} mg` : `1 × ${plan.partialDose} mg`);
    }
    return parts.length > 0 ? parts.join(' + ') : 'No dose';
  }

  /**
   * Describe how the planned total compares with the calculated deficit.
   *
   * @param {ReturnType<typeof calculateDosePlan>} plan - Calculated dose plan.
   * @returns {string} Short comparison phrase.
   */
  function formatDoseDifference(plan) {
    if (plan.left > 0) return `${formatNumber(plan.left)} mg unreplaced`;
    if (plan.over > 0) return `${formatNumber(plan.over)} mg above deficit`;
    return 'Exact match';
  }

  /**
   * Format a concise text summary line for a single regimen's dose plan.
   *
   * @param {string} label - Regimen display name.
   * @param {ReturnType<typeof calculateDosePlan>} plan - Calculated dose plan.
   * @returns {string} Summary sentence for clinical documentation.
   */
  function formatDoseSummary(label, plan) {
    const breakdown = plan.totalDoses > 0 ? formatDoseBreakdown(plan) : '0 mg';
    return `${label}: ${breakdown} = ${formatNumber(plan.given)} mg (${formatDoseDifference(plan)}).`;
  }

  /**
   * Evaluate the complete clinical pathway state from raw patient lab values.
   *
   * @param {{ hgb: number | null, ferritin: number | null, retHe: number | null, weight: number | null }} values - Patient inputs.
   * @returns {{
   *   visible: { fstep: boolean, rstep: boolean, wstep: boolean, dosing: boolean, criteriaGuide: boolean },
   *   hgbConfirmed: boolean,
   *   hgbSummaryText: string,
   *   stage: number,
   *   stopped: boolean,
   *   banner: { title: string, next: string, evidence: string, kind: string },
   *   dosing: null | {
   *     deficit: number,
   *     ironSucrose: ReturnType<typeof calculateDosePlan>,
   *     ferumoxytol: ReturnType<typeof calculateDosePlan>,
   *     summary: string
   *   }
   * }} Evaluated pathway state ready for rendering.
   */
  function evaluatePathway({ hgb, ferritin, retHe, weight }) {
    const visible = {
      fstep: false,
      rstep: false,
      wstep: false,
      dosing: false,
      criteriaGuide: false,
    };

    if (hgb === null) {
      return {
        visible,
        hgbConfirmed: false,
        hgbSummaryText: '',
        stage: 1,
        stopped: false,
        banner: {
          title: 'Awaiting hemoglobin',
          next: 'Enter hemoglobin to begin.',
          evidence: '',
          kind: '',
        },
        dosing: null,
      };
    }

    if (!isValidValue(hgb, 25)) {
      return {
        visible,
        hgbConfirmed: false,
        hgbSummaryText: '',
        stage: 1,
        stopped: false,
        banner: {
          title: 'Check hemoglobin',
          next: 'Enter Hgb between 0 and 25 g/dL.',
          evidence: '',
          kind: 'warn',
        },
        dosing: null,
      };
    }

    if (hgb >= 11) {
      return {
        visible,
        hgbConfirmed: false,
        hgbSummaryText: '',
        stage: 1,
        stopped: true,
        banner: {
          title: 'Screening not met',
          next: `Hgb ${formatNumber(hgb)} ≥ 11 g/dL — no iron studies prompted.`,
          evidence: '',
          kind: 'neutral',
        },
        dosing: null,
      };
    }

    const hgbConfirmed = true;
    const hgbSummaryText = `Hgb ${formatNumber(hgb)} < 11 g/dL. Proceed with iron studies.`;
    visible.fstep = true;

    if (ferritin === null) {
      visible.criteriaGuide = true;
      return {
        visible,
        hgbConfirmed,
        hgbSummaryText,
        stage: 2,
        stopped: false,
        banner: {
          title: 'Order iron studies',
          next: 'Order Ferritin and Reticulocyte Count (includes RET-He), then enter ferritin.',
          evidence:
            'Tip: Both can be added on if a CBC and BMP were drawn within 24 hours. Fasting is not required.',
          kind: 'warn',
        },
        dosing: null,
      };
    }

    if (!isValidValue(ferritin, 100000)) {
      visible.criteriaGuide = true;
      return {
        visible,
        hgbConfirmed,
        hgbSummaryText,
        stage: 2,
        stopped: false,
        banner: {
          title: 'Check ferritin',
          next: 'Enter a valid nonnegative ferritin.',
          evidence: '',
          kind: 'warn',
        },
        dosing: null,
      };
    }

    let evidence = '';
    if (ferritin < 45) {
      evidence = `Hgb ${formatNumber(hgb)} < 11 · Ferritin ${formatNumber(ferritin)} < 45 (RET-He not needed)`;
    } else if (ferritin >= 800) {
      return {
        visible,
        hgbConfirmed,
        hgbSummaryText,
        stage: 2,
        stopped: true,
        banner: {
          title: 'Criteria not met',
          next: 'Evaluate other causes of anemia.',
          evidence: `Ferritin ${formatNumber(ferritin)} ≥ 800 ng/mL`,
          kind: 'neutral',
        },
        dosing: null,
      };
    } else {
      visible.rstep = true;

      if (retHe === null) {
        visible.criteriaGuide = true;
        return {
          visible,
          hgbConfirmed,
          hgbSummaryText,
          stage: 2,
          stopped: false,
          banner: {
            title: 'RET-He needed',
            next: 'Enter RET-He from reticulocyte panel.',
            evidence: `Ferritin ${formatNumber(ferritin)} (45–799 ng/mL)`,
            kind: 'warn',
          },
          dosing: null,
        };
      }

      if (!isValidValue(retHe, 100)) {
        visible.criteriaGuide = true;
        return {
          visible,
          hgbConfirmed,
          hgbSummaryText,
          stage: 2,
          stopped: false,
          banner: {
            title: 'Check RET-He',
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
          hgbConfirmed,
          hgbSummaryText,
          stage: 2,
          stopped: true,
          banner: {
            title: 'Criteria not met',
            next: 'Evaluate other causes of anemia.',
            evidence: `Ferritin ${formatNumber(ferritin)} · RET-He ${formatNumber(retHe)} ≥ 32 pg`,
            kind: 'neutral',
          },
          dosing: null,
        };
      }

      evidence = `Hgb ${formatNumber(hgb)} < 11 · Ferritin ${formatNumber(ferritin)} < 800 · RET-He ${formatNumber(retHe)} < 32`;
    }

    visible.wstep = true;

    if (weight === null) {
      return {
        visible,
        hgbConfirmed,
        hgbSummaryText,
        stage: 3,
        stopped: false,
        banner: {
          title: 'Iron Deficiency Criteria Met',
          next: 'Enter weight to estimate iron deficit.',
          evidence,
          kind: 'good',
        },
        dosing: null,
      };
    }

    if (!isValidValue(weight, 500) || weight === 0) {
      return {
        visible,
        hgbConfirmed,
        hgbSummaryText,
        stage: 3,
        stopped: false,
        banner: {
          title: 'Check weight',
          next: 'Enter weight between 0 and 500 kg.',
          evidence,
          kind: 'warn',
        },
        dosing: null,
      };
    }

    const deficit = calculateGanzoniDeficit(weight, hgb);
    const ironSucrose = calculateDosePlan(
      deficit,
      REGIMENS.ironSucrose.maxDoseMg,
      REGIMENS.ironSucrose.incrementMg,
    );
    const ferumoxytol = calculateDosePlan(
      deficit,
      REGIMENS.ferumoxytol.maxDoseMg,
      REGIMENS.ferumoxytol.incrementMg,
      REGIMENS.ferumoxytol.maxDoses,
    );
    visible.dosing = true;

    const summary = [
      'Iron deficiency pathway (planning support, not an order)',
      `Hgb ${formatNumber(hgb)} g/dL; ferritin ${formatNumber(ferritin)} ng/mL${ferritin >= 45 ? `; RET-He ${formatNumber(retHe)} pg` : ''}.`,
      `Weight ${formatNumber(weight)} kg; Ganzoni deficit ${formatNumber(deficit)} mg.`,
      formatDoseSummary(REGIMENS.ironSucrose.label, ironSucrose),
      formatDoseSummary(REGIMENS.ferumoxytol.label, ferumoxytol),
    ].join('\n');

    return {
      visible,
      hgbConfirmed,
      hgbSummaryText,
      stage: 4,
      stopped: false,
      banner: {
        title: 'Iron Deficiency Criteria Met',
        next: 'Review dosing options and confirm schedule with pharmacy.',
        evidence,
        kind: 'good',
      },
      dosing: { deficit, ironSucrose, ferumoxytol, summary },
    };
  }

  /**
   * Render a single regimen's dose plan and segmented bar into its DOM card.
   *
   * @param {Document} doc - Document instance.
   * @param {ReturnType<typeof calculateDosePlan>} plan - Calculated dose plan.
   * @param {string} prefix - Element ID prefix (`'s'` or `'f'`).
   * @param {number} deficit - Total calculated iron deficit in mg.
   */
  function renderDoseCard(doc, plan, prefix, deficit) {
    const byId = (id) => doc.getElementById(id);
    byId(`${prefix}count`).textContent = `${plan.totalDoses} dose${plan.totalDoses === 1 ? '' : 's'}`;
    byId(`${prefix}breakdown`).textContent = formatDoseBreakdown(plan);
    byId(`${prefix}total`).textContent = `${formatNumber(plan.given)} mg planned`;

    const bar = byId(`${prefix}bar`);
    bar.replaceChildren();
    const barScale = Math.max(deficit, plan.given);
    if (barScale > 0) {
      plan.doses.forEach((doseMg, idx) => {
        const seg = doc.createElement('div');
        const isPartial = doseMg < plan.maxDoseMg;
        seg.className = isPartial ? 'dose-seg partial' : 'dose-seg';
        seg.style.width = `${Math.min(100, (100 * doseMg) / barScale)}%`;
        seg.title = `Dose ${idx + 1}: ${formatNumber(doseMg)} mg`;
        bar.append(seg);
      });
    }

    byId(`${prefix}remain`).textContent = formatDoseDifference(plan);
  }

  /**
   * Attach event listeners and render the interactive calculator in the browser DOM.
   *
   * @param {Document} [doc=document] - Document containing the calculator markup.
   */
  function initCalculator(doc = document) {
    const byId = (id) => doc.getElementById(id);
    const inputIds = ['h', 'f', 'r', 'w'];
    let timer;
    let editingHgb = false;

    function render() {
      const state = evaluatePathway({
        hgb: parseNumericInput(byId('h').value),
        ferritin: parseNumericInput(byId('f').value),
        retHe: parseNumericInput(byId('r').value),
        weight: parseNumericInput(byId('w').value),
      });

      const showHgbSummary = state.hgbConfirmed && !editingHgb;
      byId('hsummary').hidden = !showHgbSummary;
      byId('hstep').hidden = showHgbSummary;
      if (showHgbSummary) {
        byId('hsummary-text').textContent = state.hgbSummaryText;
      }

      for (const [id, isVisible] of Object.entries(state.visible)) {
        byId(id).hidden = !isVisible;
      }

      for (let i = 1; i <= STAGE_NAMES.length; i += 1) {
        const chip = byId(`p${i}`);
        const statusClass =
          i < state.stage
            ? 'done'
            : i === state.stage
              ? state.stopped
                ? 'stopped'
                : 'active'
              : '';
        const prefix = i < state.stage ? '✓ ' : i === state.stage && state.stopped ? '✕ ' : '';
        chip.className = `pill ${statusClass}`.trim();
        chip.textContent = `${prefix}${STAGE_NAMES[i - 1]}`;
      }

      byId('title').textContent = state.banner.title;
      byId('next').textContent = state.banner.next;
      byId('evidence').textContent = state.banner.evidence;
      byId('banner').className = `banner ${state.banner.kind}`.trim();

      if (state.dosing) {
        byId('deficit').textContent = `${formatNumber(state.dosing.deficit)} mg`;
        renderDoseCard(doc, state.dosing.ironSucrose, REGIMENS.ironSucrose.prefix, state.dosing.deficit);
        renderDoseCard(doc, state.dosing.ferumoxytol, REGIMENS.ferumoxytol.prefix, state.dosing.deficit);
        byId('fsingle').hidden = state.dosing.ferumoxytol.totalDoses !== 2;
      }
    }

    for (const id of inputIds) {
      byId(id).addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(render, 800);
      });
      byId(id).addEventListener('change', () => {
        if (id === 'h') editingHgb = false;
        clearTimeout(timer);
        render();
      });
    }

    byId('h').addEventListener('blur', () => {
      if (editingHgb) {
        editingHgb = false;
        clearTimeout(timer);
        render();
      }
    });

    byId('h').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        editingHgb = false;
        clearTimeout(timer);
        render();
      }
    });

    byId('hedit').addEventListener('click', () => {
      editingHgb = true;
      render();
      const hInput = byId('h');
      hInput.focus();
      hInput.select();
    });

    byId('reset').addEventListener('click', () => {
      editingHgb = false;
      clearTimeout(timer);
      for (const id of inputIds) {
        byId(id).value = '';
      }
      render();
      byId('h').focus();
    });

    render();
  }

  return {
    STAGE_NAMES,
    REGIMENS,
    formatNumber,
    isValidValue,
    parseNumericInput,
    calculateGanzoniDeficit,
    calculateDosePlan,
    formatDoseBreakdown,
    evaluatePathway,
    initCalculator,
  };
});
