/**
 * # Access Gate Unit Tests
 *
 * Verifies embed detection, URL password matching, cross-origin frame handling,
 * optional embedder host allowlisting, and DOM class toggling.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import access from '../access.js';

const {
  ACCESS_CONFIG,
  applyAccessGate,
  evaluateAccess,
  getEmbedderHost,
  hostMatchesPattern,
  isEmbedded,
} = access;

/**
 * Create a minimal window-like mock for testing embed and access-gate behavior.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.embedded=false] - Whether `self !== top`.
 * @param {boolean} [opts.throwOnTop=false] - Simulate cross-origin `SecurityError` accessing `top`.
 * @param {string} [opts.search=''] - Query string for `location.search`.
 * @param {string[]} [opts.ancestorOrigins] - Optional `location.ancestorOrigins`.
 * @param {string} [opts.referrer=''] - Optional `document.referrer`.
 */
function makeMockWindow({
  embedded = false,
  throwOnTop = false,
  search = '',
  ancestorOrigins,
  referrer = '',
} = {}) {
  const classes = new Set(['access-checking']);
  const win = {
    location: {
      search,
      ...(ancestorOrigins ? { ancestorOrigins } : {}),
    },
    document: {
      referrer,
      documentElement: {
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          contains: (c) => classes.has(c),
        },
      },
    },
  };
  win.self = win;

  if (throwOnTop) {
    Object.defineProperty(win, 'top', {
      get() {
        throw new Error('Blocked a frame with origin from accessing a cross-origin frame.');
      },
    });
  } else {
    win.top = embedded ? { isTop: true } : win;
  }

  return win;
}

test('isEmbedded detects top-level vs iframe vs cross-origin SecurityError', () => {
  assert.equal(isEmbedded(makeMockWindow({ embedded: false })), false);
  assert.equal(isEmbedded(makeMockWindow({ embedded: true })), true);
  assert.equal(isEmbedded(makeMockWindow({ throwOnTop: true })), true);
});

test('evaluateAccess grants direct top-level visit with the right password by default', () => {
  const win = makeMockWindow({
    embedded: false,
    search: `?${ACCESS_CONFIG.paramName}=${ACCESS_CONFIG.accessKey}`,
  });
  assert.deepEqual(evaluateAccess({ win }), { allowed: true, reason: 'granted' });
});

test('evaluateAccess denies direct top-level visit when requireEmbed is enabled', () => {
  const win = makeMockWindow({
    embedded: false,
    search: `?${ACCESS_CONFIG.paramName}=${ACCESS_CONFIG.accessKey}`,
  });
  const result = evaluateAccess({
    win,
    config: { ...ACCESS_CONFIG, requireEmbed: true },
  });
  assert.deepEqual(result, { allowed: false, reason: 'not-embedded' });
});

test('evaluateAccess denies visit with missing or wrong password', () => {
  const missing = evaluateAccess({
    win: makeMockWindow({ embedded: false, search: '' }),
  });
  assert.deepEqual(missing, { allowed: false, reason: 'invalid-password' });

  const wrong = evaluateAccess({
    win: makeMockWindow({ embedded: true, search: '?access=wrong-key' }),
  });
  assert.deepEqual(wrong, { allowed: false, reason: 'invalid-password' });
});

test('evaluateAccess grants embedded visit with the right password', () => {
  const win = makeMockWindow({
    embedded: true,
    search: `?${ACCESS_CONFIG.paramName}=${ACCESS_CONFIG.accessKey}`,
  });
  assert.deepEqual(evaluateAccess({ win }), { allowed: true, reason: 'granted' });
});

test('evaluateAccess grants cross-origin embedded frame when password matches', () => {
  const win = makeMockWindow({
    throwOnTop: true,
    search: `?${ACCESS_CONFIG.paramName}=${ACCESS_CONFIG.accessKey}`,
  });
  assert.deepEqual(evaluateAccess({ win }), { allowed: true, reason: 'granted' });
});

test('hostMatchesPattern supports exact and wildcard subdomain matching', () => {
  assert.equal(hostMatchesPattern('contoso.sharepoint.com', '*.sharepoint.com'), true);
  assert.equal(hostMatchesPattern('sharepoint.com', '*.sharepoint.com'), false);
  assert.equal(hostMatchesPattern('evilsharepoint.com', '*.sharepoint.com'), false);
  assert.equal(hostMatchesPattern('intranet.hospital.org', 'intranet.hospital.org'), true);
  assert.equal(hostMatchesPattern(null, '*.sharepoint.com'), false);
});

test('evaluateAccess enforces optional allowedEmbedHosts when configured', () => {
  const config = {
    ...ACCESS_CONFIG,
    allowedEmbedHosts: ['*.sharepoint.com'],
  };

  const allowedWin = makeMockWindow({
    embedded: true,
    search: `?access=${ACCESS_CONFIG.accessKey}`,
    ancestorOrigins: ['https://myorg.sharepoint.com'],
  });
  assert.deepEqual(evaluateAccess({ win: allowedWin, config }), {
    allowed: true,
    reason: 'granted',
  });

  const referrerWin = makeMockWindow({
    embedded: true,
    search: `?access=${ACCESS_CONFIG.accessKey}`,
    referrer: 'https://clinic.sharepoint.com/sites/heme/SitePages/Iron.aspx',
  });
  assert.equal(getEmbedderHost(referrerWin), 'clinic.sharepoint.com');
  assert.deepEqual(evaluateAccess({ win: referrerWin, config }), {
    allowed: true,
    reason: 'granted',
  });

  const deniedWin = makeMockWindow({
    embedded: true,
    search: `?access=${ACCESS_CONFIG.accessKey}`,
    referrer: 'https://untrusted.example.com/embed',
  });
  assert.deepEqual(evaluateAccess({ win: deniedWin, config }), {
    allowed: false,
    reason: 'disallowed-host',
  });
});

test('applyAccessGate toggles root classes cleanly on grant and deny', () => {
  const grantedWin = makeMockWindow({
    embedded: true,
    search: `?access=${ACCESS_CONFIG.accessKey}`,
  });
  applyAccessGate({ win: grantedWin });
  assert.equal(grantedWin.document.documentElement.classList.contains('access-checking'), false);
  assert.equal(grantedWin.document.documentElement.classList.contains('access-granted'), true);

  const deniedWin = makeMockWindow({
    embedded: false,
    search: '?access=wrong-key',
  });
  applyAccessGate({ win: deniedWin });
  assert.equal(deniedWin.document.documentElement.classList.contains('access-checking'), false);
  assert.equal(deniedWin.document.documentElement.classList.contains('access-granted'), false);
});
