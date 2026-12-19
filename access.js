/**
 * # Embed & URL Password Access Gate
 *
 * Convenience access control for GitHub Pages embeds. The page only unlocks when:
 * 1. It is loaded inside an embed (`<iframe>`), **and**
 * 2. The URL query string contains the matching password (`?access=<ACCESS_KEY>`), **and**
 * 3. (Optional) The embedder host matches `ALLOWED_EMBED_HOSTS` if that list is non-empty.
 *
 * > **Note:** This is a client-side convenience screen for static hosting, not
 * > cryptographic authentication. Anyone with repository access can inspect the source.
 */

export const ACCESS_CONFIG = Object.freeze({
  /** Query parameter name expected in the embed URL (e.g., `?access=...`). */
  paramName: 'access',
  /** Expected URL password value. Update this to rotate the embed URL password. */
  accessKey: 'iron-pathway-internal',
  /**
   * Optional list of allowed embedder hostnames (exact or wildcard `*.example.com`).
   * Leave empty to allow any `<iframe>` embed that supplies the right URL password.
   */
  allowedEmbedHosts: [],
});

/**
 * Determine whether the provided window object is running inside an embed (`<iframe>`).
 *
 * Wraps the `self !== top` check in a `try/catch` so cross-origin `SecurityError`
 * exceptions from restricted frames are treated as embedded.
 *
 * @param {Pick<Window, 'self' | 'top'>} [win=window] - Window-like object to inspect.
 * @returns {boolean} `true` when embedded in a frame, `false` when opened top-level.
 */
export function isEmbedded(win = window) {
  try {
    return win.self !== win.top;
  } catch {
    return true;
  }
}

/**
 * Extract the hostname of the embedding parent page when available.
 *
 * Checks `location.ancestorOrigins` first (Chromium/WebKit) and falls back to
 * `document.referrer`. Returns `null` when neither is available or parseable.
 *
 * @param {object} [env] - Browser-like environment containing `location` and `document`.
 * @returns {string | null} Lowercase embedder hostname, or `null` if unavailable.
 */
export function getEmbedderHost(env = globalThis) {
  const ancestorOrigins = env.location?.ancestorOrigins;
  if (ancestorOrigins && ancestorOrigins.length > 0) {
    try {
      return new URL(ancestorOrigins[0]).hostname.toLowerCase();
    } catch {
      // Fall through to document.referrer.
    }
  }

  const referrer = env.document?.referrer;
  if (referrer) {
    try {
      return new URL(referrer).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Check whether a hostname matches a configured host pattern.
 *
 * Supports exact matches (`contoso.sharepoint.com`) and leading wildcard
 * subdomain patterns (`*.sharepoint.com`).
 *
 * @param {string | null} host - Actual lowercase hostname to test.
 * @param {string} pattern - Allowed host pattern.
 * @returns {boolean} `true` if `host` matches `pattern`.
 */
export function hostMatchesPattern(host, pattern) {
  if (!host || !pattern) return false;
  const normalizedHost = host.toLowerCase();
  const normalizedPattern = pattern.toLowerCase();

  if (normalizedPattern.startsWith('*.')) {
    const suffix = normalizedPattern.slice(1); // includes leading dot, e.g. ".sharepoint.com"
    return normalizedHost.endsWith(suffix) && normalizedHost.length > suffix.length;
  }

  return normalizedHost === normalizedPattern;
}

/**
 * Evaluate whether the current page load is authorized to display the calculator.
 *
 * Requires both an embedded frame context and the exact URL password parameter.
 * If `config.allowedEmbedHosts` is non-empty, also requires the embedder hostname
 * to match at least one configured pattern.
 *
 * @param {object} [options] - Evaluation context and configuration overrides.
 * @param {Pick<Window, 'self' | 'top'> & { location?: Location, document?: Document }} [options.win=window] - Window-like object.
 * @param {string} [options.search] - Query string override (defaults to `win.location.search`).
 * @param {typeof ACCESS_CONFIG} [options.config=ACCESS_CONFIG] - Access gate configuration.
 * @returns {{ allowed: boolean, reason: 'granted' | 'not-embedded' | 'invalid-password' | 'disallowed-host' }} Result with machine-readable reason.
 */
export function evaluateAccess({
  win = globalThis,
  search = win.location?.search ?? '',
  config = ACCESS_CONFIG,
} = {}) {
  if (!isEmbedded(win)) {
    return { allowed: false, reason: 'not-embedded' };
  }

  const params = new URLSearchParams(search);
  const suppliedKey = params.get(config.paramName);
  if (suppliedKey !== config.accessKey) {
    return { allowed: false, reason: 'invalid-password' };
  }

  if (Array.isArray(config.allowedEmbedHosts) && config.allowedEmbedHosts.length > 0) {
    const embedderHost = getEmbedderHost(win);
    const hostAllowed = config.allowedEmbedHosts.some((pattern) =>
      hostMatchesPattern(embedderHost, pattern),
    );
    if (!hostAllowed) {
      return { allowed: false, reason: 'disallowed-host' };
    }
  }

  return { allowed: true, reason: 'granted' };
}

/**
 * Apply the access gate result to the current document's root `<html>` element.
 *
 * Removes `access-checking` and adds `access-granted` only when authorized.
 *
 * @param {object} [options] - Same options accepted by {@link evaluateAccess}.
 * @returns {{ allowed: boolean, reason: string }} The evaluated access result.
 */
export function applyAccessGate(options = {}) {
  const win = options.win ?? window;
  const result = evaluateAccess(options);
  const root = win.document?.documentElement;

  if (root) {
    root.classList.remove('access-checking');
    if (result.allowed) {
      root.classList.add('access-granted');
    } else {
      root.classList.remove('access-granted');
    }
  }

  return result;
}
