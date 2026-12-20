/**
 * Homura Anti-AI Shield core matcher & stylesheet builder.
 * Scopes selector matching strictly to matching hosts/paths and optionally rewrites
 * Google search URLs to classic web-only (?udm=14) mode.
 */

/**
 * Match a URL against Homura's anti-ai-rules.json site definitions.
 * @param {string} urlString
 * @param {Record<string, any>} rulesDoc
 * @param {{enabled?: boolean, googleGeminiStrip?: boolean, socialAndVideoStrip?: boolean, bypassHosts?: string[]}} prefs
 * @returns {Array<{siteKey: string, rule: any}>}
 */
export function matchAntiAiRules(urlString, rulesDoc, prefs = {}) {
  if (prefs.enabled === false || !rulesDoc?.sites) return [];

  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return [];
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return [];

  const host = parsed.hostname.toLowerCase();
  const bypassSet = new Set((prefs.bypassHosts || []).map((h) => h.toLowerCase()));
  if (bypassSet.has(host)) return [];

  const matched = [];
  for (const [siteKey, rule] of Object.entries(rulesDoc.sites)) {
    const category = rule.category;
    if (category && prefs[category] === false) continue;

    const hostMatch = (rule.hostPatterns || []).some((pat) => new RegExp(pat, "i").test(host));
    if (!hostMatch) continue;

    if (Array.isArray(rule.pathPrefixes) && rule.pathPrefixes.length > 0) {
      const pathOk = rule.pathPrefixes.some((p) => parsed.pathname.startsWith(p));
      if (!pathOk) continue;
    }
    matched.push({ siteKey, rule });
  }
  return matched;
}

/**
 * Build a pre-paint CSS string hiding all matched AI containers immediately before layout paint.
 * @param {Array<{siteKey: string, rule: any}>} matchedRules
 * @returns {string}
 */
export function buildPrePaintAntiAiCss(matchedRules) {
  const selectors = [];
  for (const { rule } of matchedRules) {
    if (Array.isArray(rule.hideSelectors)) {
      selectors.push(...rule.hideSelectors);
    }
  }
  const unique = [...new Set(selectors.filter(Boolean))];
  if (unique.length === 0) return "";
  return `${unique.join(",\n")} {\n  display: none !important;\n  visibility: hidden !important;\n  height: 0 !important;\n  min-height: 0 !important;\n  max-height: 0 !important;\n  margin: 0 !important;\n  padding: 0 !important;\n  border: 0 !important;\n  overflow: hidden !important;\n}\n`;
}

const LANDMARK_IDS = new Set([
  "main",
  "cnt",
  "rcnt",
  "center_col",
  "search",
  "rso",
  "rhs",
  "res",
  "botstuff",
  "appbar",
  "hdtb",
  "extabar",
  "top_nav",
]);

const AI_DISCLAIMER_RE = /ai overview|ai responses|generative ai|experimental|ask anything/i;

/**
 * Walk upward from a matched AI element to its outermost dedicated wrapper
 * so hiding/removing it collapses any reserved min-height skeleton or divider
 * without touching sibling organic search results.
 * @param {any} node
 * @returns {any}
 */
export function findCollapsibleAiWrapper(node) {
  let current = node;
  while (current?.parentElement) {
    const parent = current.parentElement;
    const tag = String(parent.tagName || "").toLowerCase();
    const pid = String(parent.id || "").toLowerCase();
    const role = String(parent.getAttribute?.("role") || "").toLowerCase();

    if (
      tag === "html" ||
      tag === "body" ||
      tag === "main" ||
      LANDMARK_IDS.has(pid) ||
      role === "main" ||
      role === "navigation"
    ) {
      break;
    }

    const siblings = Array.from(parent.children || []).filter((child) => child !== current);
    const hasProtectedSibling = siblings.some((sib) => {
      if (sib.getAttribute?.("data-homura-ai-hidden") === "true") return false;
      const organic = sib.querySelector?.(
        "a[href] h3, .yuRUbf, .spell_orig, #fprs, form, input, table, [role='navigation']"
      );
      if (organic) return true;
      const text = String(sib.textContent || "").trim();
      return text.length > 140 && !AI_DISCLAIMER_RE.test(text);
    });

    if (hasProtectedSibling) break;
    current = parent;
  }
  return current;
}

/**
 * Optionally enforce Google's classic web-only (?udm=14) view when enabled in Settings.
 * Does not override if the user explicitly clicked Images/Videos/News/Maps (`udm` or `tbm` already set).
 * @param {string} urlString
 * @param {{enabled?: boolean, googleClassicWebUdm14?: boolean, bypassHosts?: string[]}} prefs
 * @returns {string|null}
 */
export function maybeRewriteGoogleClassicWebUrl(urlString, prefs = {}) {
  if (prefs.enabled === false || !prefs.googleClassicWebUdm14) return null;
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const bypass = new Set((prefs.bypassHosts || []).map((h) => h.toLowerCase()));
  if (bypass.has(host)) return null;
  if (!/(^|\.)google\.[a-z.]+$/i.test(host) || !parsed.pathname.startsWith("/search")) {
    return null;
  }
  if (!parsed.searchParams.has("q")) return null;
  if (parsed.searchParams.has("udm") || parsed.searchParams.has("tbm")) return null;

  parsed.searchParams.set("udm", "14");
  return parsed.toString();
}

/**
 * Toggle a URL's hostname in/out of the Anti-AI per-site bypass list.
 * @param {string[]} bypassHosts
 * @param {string} urlOrHost
 * @returns {{bypassHosts: string[], host: string|null, bypassed: boolean}}
 */
export function toggleBypassHost(bypassHosts, urlOrHost) {
  let host = null;
  try {
    host = /^https?:/i.test(urlOrHost) ? new URL(urlOrHost).hostname.toLowerCase() : String(urlOrHost || "").trim().toLowerCase();
  } catch {
    host = null;
  }
  if (!host) {
    return { bypassHosts: [...(bypassHosts || [])], host: null, bypassed: false };
  }
  const set = new Set((bypassHosts || []).map((h) => h.toLowerCase()));
  const bypassed = !set.has(host);
  if (bypassed) set.add(host);
  else set.delete(host);
  return { bypassHosts: [...set], host, bypassed };
}
