/**
 * Pure URL tracking parameter sanitizer shared across Homura chrome,
 * Clipboard "Copy Clean Link", and unit tests.
 */

const GLOBAL_TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "utm_name",
  "utm_reader",
  "utm_viz_id",
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "_hsenc",
  "_hsmi",
  "mkt_tok",
  "ref_src",
  "ref_url",
  "yadclid",
  "oly_anon_id",
  "oly_enc_id",
  "__tn__",
]);

/**
 * Remove known click/campaign tracking parameters from HTTP(S) URLs while keeping
 * functional navigation, search, and playback parameters (`q`, `v`, `t`, `udm`).
 * @param {string} urlString
 * @returns {string}
 */
export function stripTrackingParams(urlString) {
  if (!urlString || typeof urlString !== "string") return "";
  let parsed;
  try {
    parsed = new URL(urlString.trim());
  } catch {
    return urlString;
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return urlString;

  const host = parsed.hostname.toLowerCase();
  const isMediaShareHost = /(^|\.)(youtube\.com|youtu\.be|open\.spotify\.com|spotify\.com)$/i.test(host);

  let changed = false;
  for (const key of [...parsed.searchParams.keys()]) {
    const low = key.toLowerCase();
    if (GLOBAL_TRACKING_PARAMS.has(low) || low.startsWith("utm_")) {
      parsed.searchParams.delete(key);
      changed = true;
    } else if (isMediaShareHost && low === "si") {
      parsed.searchParams.delete(key);
      changed = true;
    }
  }
  return changed ? parsed.toString() : urlString;
}
