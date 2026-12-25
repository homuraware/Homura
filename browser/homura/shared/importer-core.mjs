/**
 * Pure Day-1 browser migration parsers for Netscape HTML bookmarks, Chromium
 * JSON Bookmarks (Chrome / Edge / Brave), and exported CSV credentials.
 */

function decodeHtml(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function isValidWebUrl(url) {
  const s = String(url || "").trim();
  return /^https?:\/\//i.test(s);
}

/**
 * Parse standard exported Netscape/Firefox/Chrome/Edge HTML bookmarks into a flat list.
 */
export function parseNetscapeBookmarksHtml(htmlText, maxItems = 1500) {
  const text = String(htmlText || "");
  if (!text) return [];
  const results = [];
  const seen = new Set();

  // Track last <H3> folder heading sequentially for folder grouping
  const tokenRe = /<h3\b[^>]*>([\s\S]*?)<\/h3>|<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let currentFolder = "Imported";
  let m;
  while ((m = tokenRe.exec(text)) !== null) {
    if (m[1] !== undefined) {
      const heading = decodeHtml(m[1].replace(/<[^>]*>/g, ""));
      if (heading) currentFolder = heading.slice(0, 60);
      continue;
    }
    const attrs = m[2] || "";
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    const url = decodeHtml(hrefMatch?.[1] || "");
    if (!isValidWebUrl(url) || seen.has(url)) continue;
    seen.add(url);
    const title = decodeHtml((m[3] || "").replace(/<[^>]*>/g, "")) || url;
    results.push({ title: title.slice(0, 140), url, folder: currentFolder });
    if (results.length >= maxItems) break;
  }
  return results;
}

/**
 * Parse Chromium-based `Bookmarks` JSON files (Chrome / Edge / Brave / Vivaldi).
 */
export function parseChromiumBookmarksJson(jsonText, maxItems = 1500) {
  let root;
  try {
    root = typeof jsonText === "string" ? JSON.parse(jsonText) : jsonText;
  } catch {
    return [];
  }
  if (!root?.roots || typeof root.roots !== "object") return [];

  const results = [];
  const seen = new Set();

  const walk = (node, folderLabel) => {
    if (!node || results.length >= maxItems) return;
    if (node.type === "url" && isValidWebUrl(node.url)) {
      const url = node.url.trim();
      if (!seen.has(url)) {
        seen.add(url);
        results.push({
          title: String(node.name || url).trim().slice(0, 140),
          url,
          folder: folderLabel || "Imported",
        });
      }
      return;
    }
    const nextFolder = node.type === "folder" && node.name ? String(node.name).trim().slice(0, 60) : folderLabel;
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        walk(child, nextFolder);
        if (results.length >= maxItems) break;
      }
    }
  };

  for (const [key, tree] of Object.entries(root.roots)) {
    const label = key === "bookmark_bar" ? "Favorites" : key === "other" ? "Other Bookmarks" : "Imported";
    walk(tree, label);
  }
  return results;
}

function splitCsvRow(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/**
 * Parse Chromium / Firefox / Bitwarden CSV password exports (`url,username,password`).
 */
export function parseLoginsCsv(csvText, maxItems = 1000) {
  const lines = String(csvText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = splitCsvRow(lines[0]).map((h) => h.trim().toLowerCase());
  const urlIdx = header.findIndex((h) => h === "url" || h === "origin" || h === "login_uri" || h === "website");
  const userIdx = header.findIndex((h) => h === "username" || h === "login_username" || h === "user");
  const passIdx = header.findIndex((h) => h === "password" || h === "login_password");
  if (urlIdx < 0 || passIdx < 0) return [];

  const entries = [];
  for (const line of lines.slice(1)) {
    const cols = splitCsvRow(line);
    const rawUrl = (cols[urlIdx] || "").trim();
    const username = userIdx >= 0 ? cols[userIdx] || "" : "";
    const password = cols[passIdx] || "";
    if (!isValidWebUrl(rawUrl) || !password) continue;
    try {
      const origin = new URL(rawUrl).origin;
      entries.push({ origin, username, password });
    } catch {
      // ignore invalid origin
    }
    if (entries.length >= maxItems) break;
  }
  return entries;
}

const CHROME_EPOCH_OFFSET_US = 11644473600000000;

/**
 * Convert Chromium microsecond Windows-epoch timestamp to JS Date cleanly.
 */
export function chromeTimeToDate(chromeMicros, fallbackDate = new Date()) {
  const us = Number(chromeMicros);
  if (!Number.isFinite(us) || us <= CHROME_EPOCH_OFFSET_US) {
    return fallbackDate;
  }
  const ms = Math.floor((us - CHROME_EPOCH_OFFSET_US) / 1000);
  const now = Date.now();
  if (ms <= 0) return fallbackDate;
  return new Date(Math.min(ms, now));
}

/**
 * Convert Gecko PRTime (UNIX microseconds) to JS Date cleanly.
 */
export function prTimeToDate(prMicros, fallbackDate = new Date()) {
  const us = Number(prMicros);
  if (!Number.isFinite(us) || us <= 0) return fallbackDate;
  const ms = Math.floor(us / 1000);
  const now = Date.now();
  return new Date(Math.min(ms, now));
}

/**
 * Parse a Gecko profiles.ini file into normalized profile entries.
 */
export function parseProfilesIniText(iniText, baseAppDir) {
  const cleanBase = String(baseAppDir || "").replace(/[\\/]+$/, "");
  const sep = cleanBase.includes("\\") ? "\\" : "/";
  const lines = String(iniText || "").split(/\r?\n/);
  const profiles = [];
  let cur = null;

  const flush = () => {
    if (cur && cur.path) {
      const joined = cur.isRelative
        ? `${cleanBase}${sep}${cur.path.replace(/[\\/]+/g, sep)}`
        : cur.path;
      profiles.push({
        id: cur.path,
        name: cur.name || "Default",
        path: joined,
        isDefault: Boolean(cur.isDefault),
      });
    }
    cur = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith(";") || line.startsWith("#")) continue;
    const sec = line.match(/^\[([^\]]+)\]$/);
    if (sec) {
      flush();
      if (/^Profile\d+$/i.test(sec[1])) {
        cur = { name: "", path: "", isRelative: true, isDefault: false };
      }
      continue;
    }
    if (!cur) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim().toLowerCase();
    const v = line.slice(eq + 1).trim();
    if (k === "name") cur.name = v;
    else if (k === "path") cur.path = v;
    else if (k === "isrelative") cur.isRelative = v !== "0";
    else if (k === "default") cur.isDefault = v === "1";
  }
  flush();
  return profiles;
}

/**
 * Extract profile folder ids & display names from Chromium `Local State` JSON.
 */
export function parseChromeLocalStateProfiles(localStateJson) {
  try {
    const doc = typeof localStateJson === "string" ? JSON.parse(localStateJson) : localStateJson;
    const cache = doc?.profile?.info_cache;
    if (!cache || typeof cache !== "object") return [];
    const out = [];
    for (const [dirName, meta] of Object.entries(cache)) {
      if (!dirName) continue;
      out.push({
        id: dirName,
        name: String(meta?.name || dirName).trim() || dirName,
        userName: String(meta?.user_name || "").trim(),
      });
    }
    return out;
  } catch {
    return [];
  }
}
