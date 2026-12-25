/**
 * BrowserMigrationEngine.sys.mjs — Complete Cross-Browser Migration Engine
 * supporting Bookmarks, Passwords/Logins, Browsing History, and Search/Form History
 * across Chrome, Microsoft Edge, Brave, Opera, Vivaldi, Chromium, and Firefox.
 *
 * Uses lock-free WAL/SHM temp copies so imports succeed cleanly even while source
 * browsers are actively open.
 */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { PlacesUtils } from "resource://gre/modules/PlacesUtils.sys.mjs";
import { Sqlite } from "resource://gre/modules/Sqlite.sys.mjs";
import { LoginHelper } from "resource://gre/modules/LoginHelper.sys.mjs";
import { FormHistory } from "resource://gre/modules/FormHistory.sys.mjs";
import {
  chromeTimeToDate,
  parseChromeLocalStateProfiles,
  parseChromiumBookmarksJson,
  parseProfilesIniText,
  prTimeToDate,
} from "resource://homura/shared/importer-core.mjs";
import { decryptNssLoginField, unlockNssMasterKeys } from "resource://homura/shared/nss-pbe.mjs";

const textDecoder = new TextDecoder("utf-8", { fatal: false });

function toUint8Array(val) {
  if (!val) return new Uint8Array(0);
  if (val instanceof Uint8Array) return val;
  if (ArrayBuffer.isView(val)) return new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
  if (Array.isArray(val)) return new Uint8Array(val);
  if (typeof val === "string") {
    const out = new Uint8Array(val.length);
    for (let i = 0; i < val.length; i++) out[i] = val.charCodeAt(i) & 0xff;
    return out;
  }
  return new Uint8Array(0);
}

function bytesToLatin1(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function isHttpUrl(url) {
  return /^https?:\/\//i.test(String(url || "").trim());
}

async function querySqliteSnapshot(srcPath, sql) {
  if (!(await IOUtils.exists(srcPath))) return [];
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tmpDir = PathUtils.join(PathUtils.tempDir, `homura-mig-${stamp}`);
  await IOUtils.makeDirectory(tmpDir, { ignoreExisting: true, createAncestors: true });

  const fileName = PathUtils.filename(srcPath) || "mig.sqlite";
  const tmpDb = PathUtils.join(tmpDir, fileName);

  let conn = null;
  try {
    await IOUtils.copy(srcPath, tmpDb);
    for (const suffix of ["-wal", "-shm", "-journal"]) {
      const side = `${srcPath}${suffix}`;
      if (await IOUtils.exists(side)) {
        try {
          await IOUtils.copy(side, `${tmpDb}${suffix}`);
        } catch {
          // Optional sidecar copy failure is non-fatal
        }
      }
    }

    conn = await Sqlite.openConnection({ path: tmpDb, readOnly: true });
    return await conn.executeCached(sql);
  } catch (ex) {
    console.error("Homura Migration SQLite read failed:", srcPath, ex);
    return [];
  } finally {
    try {
      await conn?.close();
    } catch {
      // ignore close error
    }
    try {
      await IOUtils.remove(tmpDir, { recursive: true, ignoreAbsent: true });
    } catch {
      // ignore cleanup error
    }
  }
}

function getDirPath(key, envFallback = "") {
  try {
    return Services.dirsvc.get(key, Ci.nsIFile).path || "";
  } catch {
    return envFallback ? Services.env.get(envFallback) || "" : "";
  }
}

function getChromiumBrowserSpecs() {
  const localApp = getDirPath("LocalAppData", "LOCALAPPDATA") || getDirPath("Home", "USERPROFILE");
  const roamApp = getDirPath("AppData", "APPDATA");
  const specs = [];
  if (AppConstants.platform === "win") {
    if (localApp) {
      specs.push(
        { key: "edge", name: "Microsoft Edge", userDataDir: PathUtils.join(localApp, "Microsoft", "Edge", "User Data") },
        { key: "chrome", name: "Google Chrome", userDataDir: PathUtils.join(localApp, "Google", "Chrome", "User Data") },
        { key: "chrome-beta", name: "Chrome Beta", userDataDir: PathUtils.join(localApp, "Google", "Chrome Beta", "User Data") },
        { key: "brave", name: "Brave", userDataDir: PathUtils.join(localApp, "BraveSoftware", "Brave-Browser", "User Data") },
        { key: "chromium", name: "Chromium", userDataDir: PathUtils.join(localApp, "Chromium", "User Data") },
        { key: "vivaldi", name: "Vivaldi", userDataDir: PathUtils.join(localApp, "Vivaldi", "User Data") }
      );
    }
    if (roamApp) {
      specs.push(
        { key: "opera", name: "Opera", userDataDir: PathUtils.join(roamApp, "Opera Software", "Opera Stable"), singleDir: true },
        { key: "opera-gx", name: "Opera GX", userDataDir: PathUtils.join(roamApp, "Opera Software", "Opera GX Stable"), singleDir: true }
      );
    }
    return specs;
  }
  const home = getDirPath("Home", "HOME");
  const cfgBase = getDirPath("XDG_CONFIG_HOME") || (home ? PathUtils.join(home, ".config") : "");
  if (!cfgBase) return specs;
  return [
    { key: "chrome", name: "Google Chrome", userDataDir: PathUtils.join(cfgBase, "google-chrome") },
    { key: "chromium", name: "Chromium", userDataDir: PathUtils.join(cfgBase, "chromium") },
    { key: "brave", name: "Brave", userDataDir: PathUtils.join(cfgBase, "BraveSoftware", "Brave-Browser") },
  ];
}

async function discoverChromiumSources() {
  const out = [];
  for (const spec of getChromiumBrowserSpecs()) {
    try {
      if (!(await IOUtils.exists(spec.userDataDir))) continue;

      let profileCandidates = [];
      if (spec.singleDir) {
        profileCandidates.push({ id: "Default", name: "Default", path: spec.userDataDir });
      } else {
        let localStateText = "";
        const localStatePath = PathUtils.join(spec.userDataDir, "Local State");
        if (await IOUtils.exists(localStatePath)) {
          try {
            localStateText = await IOUtils.readUTF8(localStatePath);
          } catch {
            localStateText = "";
          }
        }
        const fromLocalState = parseChromeLocalStateProfiles(localStateText);
        const byDir = new Map(fromLocalState.map((p) => [p.id, p]));

        for (const child of await IOUtils.getChildren(spec.userDataDir)) {
          const stat = await IOUtils.stat(child).catch(() => null);
          if (stat?.type !== "directory") continue;
          const dirName = PathUtils.filename(child);
          if (dirName === "Default" || /^Profile\s+\d+$/i.test(dirName)) {
            const meta = byDir.get(dirName);
            profileCandidates.push({
              id: dirName,
              name: meta?.name || dirName,
              path: child,
            });
          }
        }
      }

      for (const prof of profileCandidates) {
        const hasBookmarks = await IOUtils.exists(PathUtils.join(prof.path, "Bookmarks"));
        const hasHistory = await IOUtils.exists(PathUtils.join(prof.path, "History"));
        const hasPasswords = await IOUtils.exists(PathUtils.join(prof.path, "Login Data"));
        const hasFormData = await IOUtils.exists(PathUtils.join(prof.path, "Web Data"));
        if (!hasBookmarks && !hasHistory && !hasPasswords && !hasFormData) continue;

        let lastUsedMs = 0;
        for (const f of ["History", "Bookmarks", "Login Data"]) {
          const st = await IOUtils.stat(PathUtils.join(prof.path, f)).catch(() => null);
          if (st?.lastModified && st.lastModified > lastUsedMs) lastUsedMs = st.lastModified;
        }

        const displayProf = prof.name === prof.id ? prof.id : `${prof.name} (${prof.id})`;
        out.push({
          id: `${spec.key}:${prof.id}`,
          family: "chromium",
          browserKey: spec.key,
          browserName: spec.name,
          profileName: prof.name,
          label: `${spec.name} — ${displayProf}`,
          path: prof.path,
          userDataDir: spec.userDataDir,
          capabilities: {
            bookmarks: hasBookmarks,
            history: hasHistory,
            searchHistory: hasHistory,
            formData: hasFormData,
            passwords: hasPasswords,
          },
          lastUsedMs,
        });
      }
    } catch {
      // Skip inaccessible install
    }
  }
  return out;
}

async function discoverFirefoxSources() {
  const out = [];
  let roamApp = "";
  try {
    roamApp = Services.dirsvc.get("AppData", Ci.nsIFile).path;
  } catch {
    return out;
  }
  const roots = [PathUtils.join(roamApp, "Mozilla", "Firefox")];
  try {
    const localApp = getDirPath("LocalAppData", "LOCALAPPDATA");
    const pkgDir = localApp ? PathUtils.join(localApp, "Packages") : "";
    if (pkgDir && (await IOUtils.exists(pkgDir))) {
      for (const pkg of await IOUtils.getChildren(pkgDir)) {
        if (/^Mozilla\.Firefox_/i.test(PathUtils.filename(pkg))) {
          roots.push(PathUtils.join(pkg, "LocalCache", "Roaming", "Mozilla", "Firefox"));
        }
      }
    }
  } catch {
    // ignore store scan errors
  }

  for (const ffRoot of roots) {
    if (!(await IOUtils.exists(ffRoot))) continue;

    const profiles = [];
    const iniPath = PathUtils.join(ffRoot, "profiles.ini");
    if (await IOUtils.exists(iniPath)) {
      try {
        const iniText = await IOUtils.readUTF8(iniPath);
        profiles.push(...parseProfilesIniText(iniText, ffRoot));
      } catch {
        // fallback below
      }
    }

    // Ensure any profile folder not listed in profiles.ini is also discovered
    const seenPaths = new Set(profiles.map((p) => p.path.toLowerCase()));
    const subProfilesDir = PathUtils.join(ffRoot, "Profiles");
    if (await IOUtils.exists(subProfilesDir)) {
      for (const child of await IOUtils.getChildren(subProfilesDir)) {
        const st = await IOUtils.stat(child).catch(() => null);
        if (st?.type !== "directory") continue;
        if (!seenPaths.has(child.toLowerCase())) {
          profiles.push({
            id: PathUtils.filename(child),
            name: PathUtils.filename(child),
            path: child,
            isDefault: false,
          });
        }
      }
    }

    for (const prof of profiles) {
      if (!(await IOUtils.exists(prof.path))) continue;
      const hasPlaces = await IOUtils.exists(PathUtils.join(prof.path, "places.sqlite"));
      const hasForm = await IOUtils.exists(PathUtils.join(prof.path, "formhistory.sqlite"));
      const hasLogins =
        (await IOUtils.exists(PathUtils.join(prof.path, "logins.json"))) &&
        (await IOUtils.exists(PathUtils.join(prof.path, "key4.db")));
      if (!hasPlaces && !hasForm && !hasLogins) continue;

      let lastUsedMs = 0;
      for (const f of ["places.sqlite", "logins.json", "formhistory.sqlite"]) {
        const st = await IOUtils.stat(PathUtils.join(prof.path, f)).catch(() => null);
        if (st?.lastModified && st.lastModified > lastUsedMs) lastUsedMs = st.lastModified;
      }

      out.push({
        id: `gecko:${prof.id}`,
        family: "gecko",
        browserKey: "gecko",
        browserName: "Firefox",
        profileName: prof.name,
        label: `Firefox — ${prof.name}${prof.isDefault ? " (Default)" : ""}`,
        path: prof.path,
        userDataDir: ffRoot,
        capabilities: {
          bookmarks: hasPlaces,
          history: hasPlaces,
          searchHistory: hasPlaces || hasForm,
          formData: hasForm,
          passwords: hasLogins,
        },
        lastUsedMs,
      });
    }
  }
  return out;
}

async function getChromiumAesKey(userDataDir) {
  if (AppConstants.platform !== "win") return null;
  const localStatePath = PathUtils.join(userDataDir, "Local State");
  if (!(await IOUtils.exists(localStatePath))) return null;
  try {
    const localState = await IOUtils.readJSON(localStatePath);
    const b64Key = localState?.os_crypt?.encrypted_key;
    if (!b64Key) return null;
    const withHeader = atob(b64Key);
    if (!withHeader.startsWith("DPAPI")) return null;
    const encryptedKey = withHeader.slice(5);
    const { OSCrypto } = ChromeUtils.importESModule("resource://gre/modules/OSCrypto_win.sys.mjs");
    const osCrypto = new OSCrypto();
    try {
      const keyData = osCrypto.decryptData(encryptedKey, null, "bytes");
      return await crypto.subtle.importKey("raw", new Uint8Array(keyData), "AES-GCM", false, ["decrypt"]);
    } finally {
      osCrypto.finalize();
    }
  } catch (ex) {
    console.error("Failed unlocking Chromium DPAPI master key:", ex);
    return null;
  }
}

async function decryptChromiumPassword(cipherBytes, aesKey, osCrypto) {
  if (!cipherBytes?.length) return { ok: false, reason: "empty" };
  const header3 = String.fromCharCode(cipherBytes[0], cipherBytes[1], cipherBytes[2] || 0);
  if (header3 === "v20") {
    return { ok: false, reason: "v20" };
  }
  if (header3 === "v10" || header3 === "v11") {
    if (!aesKey || cipherBytes.length <= 15) return { ok: false, reason: "no-key" };
    try {
      const iv = cipherBytes.subarray(3, 15);
      const enc = cipherBytes.subarray(15);
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, enc);
      return { ok: true, value: textDecoder.decode(new Uint8Array(plain)) };
    } catch {
      return { ok: false, reason: "decrypt-error" };
    }
  }
  // Legacy unversioned DPAPI ciphertext
  if (osCrypto) {
    try {
      const plain = osCrypto.decryptData(bytesToLatin1(cipherBytes));
      return { ok: true, value: plain };
    } catch {
      return { ok: false, reason: "dpapi-error" };
    }
  }
  return { ok: false, reason: "unsupported" };
}

async function insertDeduplicatedBookmarks(items) {
  if (!items?.length) return 0;
  const existingUrls = new Set();
  try {
    const tree = await PlacesUtils.promiseBookmarksTree();
    const walk = (node) => {
      if (node?.uri) existingUrls.add(node.uri);
      for (const ch of node?.children || []) walk(ch);
    };
    walk(tree);
  } catch {
    // ignore fetch failures
  }

  const folderGuids = new Map();
  let added = 0;

  for (const item of items) {
    const url = String(item?.url || "").trim();
    if (!isHttpUrl(url) || existingUrls.has(url)) continue;
    existingUrls.add(url);

    let parentGuid = PlacesUtils.bookmarks.toolbarGuid;
    const folderName = String(item.folder || "Imported").trim().slice(0, 80);
    if (folderName) {
      if (!folderGuids.has(folderName)) {
        try {
          const created = await PlacesUtils.bookmarks.insert({
            type: PlacesUtils.bookmarks.TYPE_FOLDER,
            parentGuid: PlacesUtils.bookmarks.toolbarGuid,
            title: folderName,
          });
          folderGuids.set(folderName, created.guid);
        } catch {
          folderGuids.set(folderName, PlacesUtils.bookmarks.toolbarGuid);
        }
      }
      parentGuid = folderGuids.get(folderName) || PlacesUtils.bookmarks.toolbarGuid;
    }

    try {
      await PlacesUtils.bookmarks.insert({
        parentGuid,
        title: String(item.title || url).slice(0, 200),
        url,
      });
      added += 1;
    } catch {
      // skip rejected URI
    }
  }
  return added;
}

async function insertHistoryBatch(pageInfos) {
  if (!pageInfos?.length) return 0;
  let inserted = 0;
  const BATCH = 250;
  for (let i = 0; i < pageInfos.length; i += BATCH) {
    const slice = pageInfos.slice(i, i + BATCH);
    try {
      await PlacesUtils.history.insertMany(slice);
      inserted += slice.length;
    } catch (ex) {
      // Retry smaller entries individually on malformed URL edge cases
      for (const one of slice) {
        try {
          await PlacesUtils.history.insert(one);
          inserted += 1;
        } catch {
          // ignore bad URL
        }
      }
      console.error("Batch history insert fallback:", ex);
    }
  }
  return inserted;
}

async function insertFormHistoryOps(ops) {
  if (!ops?.length) return 0;
  let total = 0;
  const BATCH = 200;
  for (let i = 0; i < ops.length; i += BATCH) {
    const chunk = ops.slice(i, i + BATCH);
    try {
      await FormHistory.update(chunk);
      total += chunk.length;
    } catch (ex) {
      console.error("FormHistory update batch error:", ex);
    }
  }
  return total;
}

export const BrowserMigrationEngine = {
  async discoverSources() {
    const [chromium, ff] = await Promise.all([
      discoverChromiumSources(),
      discoverFirefoxSources(),
    ]);
    return [...chromium, ...ff].sort((a, b) => (b.lastUsedMs || 0) - (a.lastUsedMs || 0));
  },

  async migrateFromSource({
    sourceId,
    types = { bookmarks: true, history: true, searchHistory: true, formData: true, passwords: true },
    enableHistoryIfImported = true,
  } = {}) {
    const allSources = await this.discoverSources();
    const target =
      allSources.find((s) => s.id === sourceId) ||
      allSources[0] ||
      null;

    if (!target) {
      return {
        ok: false,
        error: "No local browser profiles detected.",
        counts: { bookmarks: 0, history: 0, searchHistory: 0, formData: 0, passwords: 0, passwordsLockedV20: 0 },
        notes: [],
      };
    }

    const wantBookmarks = Boolean(types?.bookmarks);
    const wantHistory = Boolean(types?.history);
    const wantSearchHistory = Boolean(types?.searchHistory ?? wantHistory);
    const wantFormData = Boolean(types?.formData ?? wantSearchHistory);
    const wantPasswords = Boolean(types?.passwords);

    // Ensure history stays enabled & visible in Homura when user explicitly chooses to import history/search history
    let enabledHistoryPref = false;
    if ((wantHistory || wantSearchHistory) && enableHistoryIfImported) {
      if (!Services.prefs.getBoolPref("places.history.enabled", false)) {
        Services.prefs.setBoolPref("places.history.enabled", true);
        Services.prefs.setBoolPref("browser.formfill.enable", true);
        Services.prefs.setBoolPref("browser.urlbar.suggest.history", true);
        enabledHistoryPref = true;
      }
    }

    const counts = {
      bookmarks: 0,
      history: 0,
      searchHistory: 0,
      formData: 0,
      passwords: 0,
      passwordsLockedV20: 0,
      passwordsPrimaryLocked: false,
    };
    const notes = [];

    if (target.family === "chromium") {
      // 1. Chromium Bookmarks
      if (wantBookmarks && target.capabilities.bookmarks) {
        try {
          const rawBm = await IOUtils.readUTF8(PathUtils.join(target.path, "Bookmarks"));
          const parsed = parseChromiumBookmarksJson(rawBm, 3000).map((b) => ({
            ...b,
            folder: `${target.browserName} · ${b.folder || "Favorites"}`,
          }));
          counts.bookmarks += await insertDeduplicatedBookmarks(parsed);
        } catch (ex) {
          notes.push(`Bookmarks read skipped (${String(ex?.message || ex)})`);
        }
      }

      // 2. Chromium History + Keyword Search History
      const historyDb = PathUtils.join(target.path, "History");
      if (wantHistory && target.capabilities.history) {
        const rows = await querySqliteSnapshot(
          historyDb,
          "SELECT url, title, last_visit_time, typed_count FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT 4000"
        );
        const pageInfos = [];
        const fallback = new Date();
        for (const r of rows) {
          const url = r.getResultByName("url");
          if (!isHttpUrl(url)) continue;
          const typed = Number(r.getResultByName("typed_count")) || 0;
          pageInfos.push({
            url,
            title: String(r.getResultByName("title") || ""),
            visits: [
              {
                transition: typed > 0 ? PlacesUtils.history.TRANSITIONS.TYPED : PlacesUtils.history.TRANSITIONS.LINK,
                date: chromeTimeToDate(r.getResultByName("last_visit_time"), fallback),
              },
            ],
          });
        }
        counts.history += await insertHistoryBatch(pageInfos);
      }

      if (wantSearchHistory && target.capabilities.searchHistory) {
        const sRows = await querySqliteSnapshot(
          historyDb,
          "SELECT k.term, u.url, u.last_visit_time FROM keyword_search_terms k JOIN urls u ON k.url_id = u.id ORDER BY u.last_visit_time DESC LIMIT 1500"
        );
        const ops = [];
        const searchUrls = [];
        const seenTerms = new Set();
        const fallback = new Date();
        for (const r of sRows) {
          const term = String(r.getResultByName("term") || "").trim();
          const url = r.getResultByName("url");
          if (!term || seenTerms.has(term.toLowerCase())) continue;
          seenTerms.add(term.toLowerCase());
          const dt = chromeTimeToDate(r.getResultByName("last_visit_time"), fallback);
          const us = dt.getTime() * 1000;
          ops.push({
            op: "add",
            fieldname: "searchbar-history",
            value: term,
            timesUsed: 1,
            firstUsed: us,
            lastUsed: us,
          });
          if (isHttpUrl(url)) {
            searchUrls.push({
              url,
              title: term,
              visits: [{ transition: PlacesUtils.history.TRANSITIONS.TYPED, date: dt }],
            });
          }
        }
        counts.searchHistory += await insertFormHistoryOps(ops);
        if (searchUrls.length) {
          await insertHistoryBatch(searchUrls);
        }
      }

      // 3. Chromium Form / Search Autofill (Web Data)
      if (wantFormData && target.capabilities.formData) {
        const webDb = PathUtils.join(target.path, "Web Data");
        const fRows = await querySqliteSnapshot(
          webDb,
          "SELECT name, value, count, date_created, date_last_used FROM autofill LIMIT 2000"
        );
        const ops = [];
        for (const r of fRows) {
          const fieldname = String(r.getResultByName("name") || "").trim();
          const value = String(r.getResultByName("value") || "").trim();
          if (!fieldname || !value) continue;
          const firstUsed = (Number(r.getResultByName("date_created")) || 0) * 1000000;
          const lastUsed = (Number(r.getResultByName("date_last_used")) || 0) * 1000000;
          ops.push({
            op: "add",
            fieldname,
            value,
            timesUsed: Number(r.getResultByName("count")) || 1,
            firstUsed: firstUsed || Date.now() * 1000,
            lastUsed: lastUsed || Date.now() * 1000,
          });
        }
        counts.formData += await insertFormHistoryOps(ops);
      }

      // 4. Chromium Passwords (Login Data)
      if (wantPasswords && target.capabilities.passwords) {
        const loginDb = PathUtils.join(target.path, "Login Data");
        const lRows = await querySqliteSnapshot(
          loginDb,
          "SELECT origin_url, action_url, username_element, username_value, password_element, password_value FROM logins WHERE blacklisted_by_user = 0 LIMIT 2000"
        );
        if (lRows.length) {
          const aesKey = await getChromiumAesKey(target.userDataDir);
          let osCrypto = null;
          if (AppConstants.platform === "win") {
            try {
              const { OSCrypto } = ChromeUtils.importESModule("resource://gre/modules/OSCrypto_win.sys.mjs");
              osCrypto = new OSCrypto();
            } catch {
              osCrypto = null;
            }
          }
          const logins = [];
          try {
            for (const r of lRows) {
              const rawOrigin = String(r.getResultByName("origin_url") || "").trim();
              if (!isHttpUrl(rawOrigin)) continue;
              let origin = "";
              try {
                origin = new URL(rawOrigin).origin;
              } catch {
                continue;
              }
              const cipherBytes = toUint8Array(r.getResultByName("password_value"));
              const dec = await decryptChromiumPassword(cipherBytes, aesKey, osCrypto);
              if (!dec.ok) {
                if (dec.reason === "v20") counts.passwordsLockedV20 += 1;
                continue;
              }
              if (!dec.value) continue;

              const actionOrigin = isHttpUrl(r.getResultByName("action_url"))
                ? new URL(r.getResultByName("action_url")).origin
                : origin;
              const info = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
              info.init(
                origin,
                actionOrigin,
                null,
                String(r.getResultByName("username_value") || ""),
                dec.value,
                String(r.getResultByName("username_element") || ""),
                String(r.getResultByName("password_element") || "")
              );
              logins.push(info);
            }
          } finally {
            try {
              osCrypto?.finalize();
            } catch {
              // ignore
            }
          }
          if (logins.length) {
            try {
              const res = await LoginHelper.maybeImportLogins(logins);
              counts.passwords += Array.isArray(res) ? res.length : logins.length;
            } catch {
              for (const info of logins) {
                try {
                  await Services.logins.addLoginAsync(info);
                  counts.passwords += 1;
                } catch {
                  // duplicate
                }
              }
            }
          }
          if (counts.passwordsLockedV20 > 0) {
            notes.push(
              `${counts.passwordsLockedV20} password(s) use newer Chromium v20 App-Bound Encryption — export a Passwords .csv file from ${target.browserName} and click "Import Passwords .csv" to bring those over.`
            );
          }
        }
      }
    } else if (target.family === "gecko") {
      const placesDb = PathUtils.join(target.path, "places.sqlite");

      // 1. Firefox Bookmarks
      if (wantBookmarks && target.capabilities.bookmarks) {
        const bRows = await querySqliteSnapshot(
          placesDb,
          "SELECT p.url AS url, COALESCE(NULLIF(b.title, ''), p.title, p.url) AS title, COALESCE(NULLIF(f.title, ''), 'Bookmarks') AS folderTitle FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id LEFT JOIN moz_bookmarks f ON b.parent = f.id WHERE b.type = 1 AND (substr(lower(p.url), 1, 7) = 'http://' OR substr(lower(p.url), 1, 8) = 'https://') ORDER BY b.id ASC LIMIT 3000"
        );
        const bmItems = [];
        for (const r of bRows) {
          const url = String(r.getResultByName("url") || "").trim();
          if (!isHttpUrl(url)) continue;
          const folderTitle = String(r.getResultByName("folderTitle") || "Bookmarks").trim();
          bmItems.push({
            url,
            title: String(r.getResultByName("title") || url),
            folder: `Firefox · ${folderTitle}`,
          });
        }
        counts.bookmarks += await insertDeduplicatedBookmarks(bmItems);
      }

      // 2. Firefox History
      if (wantHistory && target.capabilities.history) {
        const hRows = await querySqliteSnapshot(
          placesDb,
          "SELECT p.url AS url, p.title AS title, MAX(COALESCE(v.visit_date, p.last_visit_date)) AS visit_date, p.typed AS typed FROM moz_places p LEFT JOIN moz_historyvisits v ON v.place_id = p.id WHERE (substr(lower(p.url), 1, 7) = 'http://' OR substr(lower(p.url), 1, 8) = 'https://') AND p.hidden = 0 AND COALESCE(v.visit_date, p.last_visit_date) > 0 GROUP BY p.id ORDER BY visit_date DESC LIMIT 4000"
        );
        const pageInfos = [];
        const fallback = new Date();
        for (const r of hRows) {
          const url = String(r.getResultByName("url") || "").trim();
          if (!isHttpUrl(url)) continue;
          const typed = Number(r.getResultByName("typed")) || 0;
          pageInfos.push({
            url,
            title: String(r.getResultByName("title") || ""),
            visits: [
              {
                transition: typed > 0 ? PlacesUtils.history.TRANSITIONS.TYPED : PlacesUtils.history.TRANSITIONS.LINK,
                date: prTimeToDate(r.getResultByName("visit_date"), fallback),
              },
            ],
          });
        }
        counts.history += await insertHistoryBatch(pageInfos);
      }

      // 3. Firefox Search Bar History & URL Bar Typed Queries + Form History
      if ((wantSearchHistory || wantFormData) && target.capabilities.formData) {
        const fhDb = PathUtils.join(target.path, "formhistory.sqlite");
        const fhRows = await querySqliteSnapshot(
          fhDb,
          "SELECT fieldname, value, timesUsed, firstUsed, lastUsed FROM moz_formhistory ORDER BY lastUsed DESC LIMIT 3000"
        );
        const searchOps = [];
        const formOps = [];
        for (const r of fhRows) {
          const fieldname = String(r.getResultByName("fieldname") || "").trim();
          const value = String(r.getResultByName("value") || "").trim();
          if (!fieldname || !value) continue;
          const op = {
            op: "add",
            fieldname,
            value,
            timesUsed: Number(r.getResultByName("timesUsed")) || 1,
            firstUsed: Number(r.getResultByName("firstUsed")) || Date.now() * 1000,
            lastUsed: Number(r.getResultByName("lastUsed")) || Date.now() * 1000,
          };
          if (fieldname === "searchbar-history") {
            if (wantSearchHistory) searchOps.push(op);
          } else if (wantFormData) {
            formOps.push(op);
          }
        }
        if (searchOps.length) counts.searchHistory += await insertFormHistoryOps(searchOps);
        if (formOps.length) counts.formData += await insertFormHistoryOps(formOps);
      }

      if (wantSearchHistory && target.capabilities.searchHistory) {
        const inpRows = await querySqliteSnapshot(
          placesDb,
          "SELECT i.input AS term, p.url AS url, p.last_visit_date AS visit_date FROM moz_inputhistory i JOIN moz_places p ON i.place_id = p.id WHERE (substr(lower(p.url), 1, 7) = 'http://' OR substr(lower(p.url), 1, 8) = 'https://') ORDER BY i.use_count DESC LIMIT 1000"
        );
        const inputSearchOps = [];
        const inputVisits = [];
        const fallback = new Date();
        for (const r of inpRows) {
          const term = String(r.getResultByName("term") || "").trim();
          const url = String(r.getResultByName("url") || "").trim();
          if (!term) continue;
          const dt = prTimeToDate(r.getResultByName("visit_date"), fallback);
          const us = dt.getTime() * 1000;
          if (!/^(https?:|www\.)/i.test(term)) {
            inputSearchOps.push({
              op: "add",
              fieldname: "searchbar-history",
              value: term,
              timesUsed: 1,
              firstUsed: us,
              lastUsed: us,
            });
          }
          if (isHttpUrl(url)) {
            inputVisits.push({
              url,
              title: term,
              visits: [{ transition: PlacesUtils.history.TRANSITIONS.TYPED, date: dt }],
            });
          }
        }
        counts.searchHistory += await insertFormHistoryOps(inputSearchOps);
        if (inputVisits.length) {
          await insertHistoryBatch(inputVisits);
        }
      }

      // 4. Firefox Passwords (key4.db + logins.json)
      if (wantPasswords && target.capabilities.passwords) {
        try {
          const loginsDoc = await IOUtils.readJSON(PathUtils.join(target.path, "logins.json"));
          const rawLogins = Array.isArray(loginsDoc?.logins) ? loginsDoc.logins : [];
          if (rawLogins.length) {
            const key4Path = PathUtils.join(target.path, "key4.db");
            const metaRows = await querySqliteSnapshot(
              key4Path,
              "SELECT item1, item2 FROM metaData WHERE id = 'password' LIMIT 1"
            );
            const privRows = await querySqliteSnapshot(
              key4Path,
              "SELECT a11 FROM nssPrivate WHERE a11 IS NOT NULL"
            );
            const globalSaltBytes = toUint8Array(metaRows[0]?.getResultByName("item1"));
            const passwordCheckBlob = toUint8Array(metaRows[0]?.getResultByName("item2"));
            const a11Blobs = privRows.map((pr) => toUint8Array(pr.getResultByName("a11")));

            const unlock = await unlockNssMasterKeys({
              globalSaltBytes,
              passwordCheckBlob,
              a11Blobs,
              masterPassword: "",
            });
            if (!unlock.ok) {
              counts.passwordsPrimaryLocked = Boolean(unlock.lockedByPrimaryPassword);
              notes.push(
                "Source Firefox profile is protected by a Primary Password — unlock/export Passwords CSV there and click \"Import Passwords .csv\"."
              );
            } else {
              const loginsToAdd = [];
              for (const row of rawLogins) {
                try {
                  const origin = String(row.origin || row.hostname || "").trim();
                  if (!isHttpUrl(origin)) continue;
                  const username = row.encryptedUsername
                    ? await decryptNssLoginField(row.encryptedUsername, unlock)
                    : "";
                  const password = row.encryptedPassword
                    ? await decryptNssLoginField(row.encryptedPassword, unlock)
                    : "";
                  if (!password) continue;

                  const realm = String(row.httpRealm || "").trim() || null;
                  const rawSubmit = row.formSubmitURL ?? row.formActionOrigin ?? "";
                  const formSubmitURL = realm
                    ? null
                    : (isHttpUrl(rawSubmit) ? new URL(rawSubmit).origin : origin);
                  const info = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
                  info.init(
                    new URL(origin).origin,
                    formSubmitURL,
                    realm,
                    username,
                    password,
                    row.usernameField || "",
                    row.passwordField || ""
                  );
                  loginsToAdd.push(info);
                } catch {
                  // skip corrupt entry
                }
              }
              if (loginsToAdd.length) {
                try {
                  const res = await LoginHelper.maybeImportLogins(loginsToAdd);
                  counts.passwords += Array.isArray(res) ? res.length : loginsToAdd.length;
                } catch {
                  for (const info of loginsToAdd) {
                    try {
                      await Services.logins.addLoginAsync(info);
                      counts.passwords += 1;
                    } catch {
                      // duplicate
                    }
                  }
                }
              }
            }
          }
        } catch (ex) {
          notes.push(`Passwords migration note: ${String(ex?.message || ex)}`);
        }
      }
    }

    return {
      ok: true,
      sourceId: target.id,
      sourceLabel: target.label,
      browserName: target.browserName,
      enabledHistoryPref,
      counts,
      notes,
    };
  },

  async migrateAllDetected({ enableHistoryIfImported = false } = {}) {
    const sources = await this.discoverSources();
    const sourcesDetected = [];
    const totals = { bookmarks: 0, history: 0, searchHistory: 0, formData: 0, passwords: 0, passwordsLockedV20: 0 };
    const notes = [];
    for (const s of sources) {
      const res = await this.migrateFromSource({
        sourceId: s.id,
        types: { bookmarks: true, history: enableHistoryIfImported, searchHistory: true, formData: true, passwords: true },
        enableHistoryIfImported,
      });
      if (res.ok) {
        const parts = [];
        if (res.counts.bookmarks) parts.push(`${res.counts.bookmarks} bm`);
        if (res.counts.passwords) parts.push(`${res.counts.passwords} pw`);
        if (res.counts.searchHistory) parts.push(`${res.counts.searchHistory} searches`);
        sourcesDetected.push(parts.length ? `${s.browserName} (${parts.join(", ")})` : s.browserName);
        totals.bookmarks += res.counts.bookmarks;
        totals.history += res.counts.history;
        totals.searchHistory += res.counts.searchHistory;
        totals.formData += res.counts.formData;
        totals.passwords += res.counts.passwords;
        totals.passwordsLockedV20 += res.counts.passwordsLockedV20;
        notes.push(...res.notes);
      }
    }
    return {
      ok: true,
      importedCount: totals.bookmarks + totals.passwords + totals.searchHistory + totals.history,
      totalFound: sources.length,
      sourcesDetected,
      counts: totals,
      notes,
    };
  },
};
