import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHarnessServer } from "../server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function parsePrefsJs(text) {
  const map = new Map();
  const re = /(?:pref|lockPref|defaultPref)\(\s*"([^"]+)"\s*,\s*(true|false|-?\d+|"[^"]*")\s*\);/g;
  for (const match of text.matchAll(re)) {
    const [, key, raw] = match;
    if (raw === "true") map.set(key, true);
    else if (raw === "false") map.set(key, false);
    else if (raw.startsWith('"') && raw.endsWith('"')) map.set(key, raw.slice(1, -1));
    else map.set(key, Number(raw));
  }
  return map;
}

test("Audit: mozconfig, policies.json, homura_prefs.js, and Anti-AI rules enforce zero-AI, zero-telemetry, and uBlock badware shield", () => {
  const mozconfig = fs.readFileSync(path.join(REPO_ROOT, "mozconfig.homura-win64"), "utf-8");
  for (const flag of [
    "--with-app-basename=Homura",
    "--disable-crashreporter",
    "--disable-updater",
    "--enable-eme=widevine",
    "MOZ_TELEMETRY_REPORTING=",
  ]) {
    assert.ok(mozconfig.includes(flag), `mozconfig missing ${flag}`);
  }

  const prefsText = fs.readFileSync(
    path.join(REPO_ROOT, "browser/homura/config/homura_prefs.js"),
    "utf-8"
  );
  const prefs = parsePrefsJs(prefsText);
  for (const falseKey of [
    "browser.ml.enable",
    "browser.ml.chat.enabled",
    "browser.aiwindow.enabled",
    "browser.translations.enable",
    "dom.webnn.enabled",
    "toolkit.telemetry.enabled",
    "datareporting.healthreport.uploadEnabled",
    "app.normandy.enabled",
    "extensions.pocket.enabled",
    "places.history.enabled",
    "browser.urlbar.suggest.history",
    "app.update.auto",
    "privacy.resistFingerprinting",
    "browser.preonboarding.enabled",
    "browser.preonboarding.requireAction",
    "browser.aboutwelcome.enabled",
    "browser.aboutwelcome.experimentsGate.enabled",
    "browser.laterrun.enabled",
    "browser.shell.checkDefaultBrowser",
    "browser.preferences.moreFromMozilla",
    "browser.vpn_promo.enabled",
    "browser.ipProtection.enabled",
    "identity.fxaccounts.enabled",
    "messaging-system.rsexperimentloader.enabled",
  ]) {
    assert.equal(prefs.get(falseKey), false, `Expected ${falseKey} to be false`);
  }
  for (const trueKey of [
    "dom.security.https_only_mode",
    "dom.disable_open_during_load",
    "homura.antiAi.enabled",
    "homura.antiAi.googleGeminiStrip",
    "homura.thermal.streamingShield",
    "homura.ramBadge.enabled",
    "media.hardware-video-decoding.enabled",
    "media.videocontrols.picture-in-picture.enabled",
    "termsofuse.bypassNotification",
    "datareporting.policy.dataSubmissionPolicyBypassNotification",
    "trailhead.firstrun.didSeeAboutWelcome",
    "trailhead.firstrun.didHandleCampaignAction",
    "browser.privacySegmentation.createdShortcut",
  ]) {
    assert.equal(prefs.get(trueKey), true, `Expected ${trueKey} to be true`);
  }
  assert.equal(prefs.get("ui.systemUsesDarkTheme"), 1);
  assert.equal(prefs.get("homura.ramBadge.displayMode"), "flame");
  assert.equal(prefs.get("homura.ui.toolbarButtons"), "workspaces,ram,bookmarks,downloads,shield,timetravel");
  assert.equal(prefs.get("extensions.activeThemeID"), "firefox-compact-dark@mozilla.org");
  assert.equal(prefs.get("browser.display.background_color"), "#0E0918");
  assert.equal(prefs.get("browser.display.background_color.dark"), "#0E0918");
  assert.equal(prefs.get("termsofuse.acceptedVersion"), 999);
  assert.equal(prefs.get("datareporting.policy.dataSubmissionPolicyAcceptedVersion"), 999);

  const policiesDoc = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "browser/homura/config/homura_policies.json"), "utf-8")
  );
  const policies = policiesDoc.policies;
  assert.equal(policies.DisableAppUpdate, true);
  assert.equal(policies.BackgroundAppUpdate, false);
  assert.equal(policies.DisableDefaultBrowserAgent, true);
  assert.equal(policies.DisableTelemetry, true);
  assert.equal(policies.DisablePocket, true);
  assert.equal(policies.SkipTermsOfUse, true);
  assert.equal(policies.IPProtectionAvailable, false);
  assert.equal(policies.OverrideFirstRunPage, "");
  assert.equal(policies.OverridePostUpdatePage, "");
  assert.equal(policies.GenerativeAI.Enabled, false);
  assert.equal(policies.GenerativeAI.Locked, true);
  assert.equal(policies.AIControls.Default.Value, "blocked");
  assert.equal(policies.AIControls.Default.Locked, true);
  assert.equal(policies.UserMessaging.SkipOnboarding, true);
  assert.equal(policies.UserMessaging.WhatsNew, false);
  assert.equal(policies.UserMessaging.MoreFromMozilla, false);
  assert.equal(policies.UserMessaging.FirefoxLabs, false);
  assert.equal(policies.SearchEngines.Default, "Startpage");

  const ubLists = new Set(
    policies["3rdparty"].Extensions["uBlock0@raymondhill.net"].selectedFilterLists
  );
  for (const listName of [
    "ublock-badware",
    "urlhaus-1",
    "plowe-0",
    "easylist",
    "easyprivacy",
    "ublock-annoyances",
    "adguard-popup-overlays",
  ]) {
    assert.ok(ubLists.has(listName), `Missing uBlock list ${listName}`);
  }

  const rules = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "browser/homura/config/anti-ai-rules.json"), "utf-8")
  );
  for (const siteKey of [
    "google_search",
    "youtube",
    "bing_search",
    "amazon",
    "reddit",
    "x_twitter",
    "duckduckgo",
  ]) {
    assert.ok(rules.sites[siteKey], `Missing anti-ai site ${siteKey}`);
    for (const pat of rules.sites[siteKey].hostPatterns) {
      assert.doesNotThrow(() => new RegExp(pat));
    }
  }
});

test("Harness HTTP Server: serves simulator shell, production XHTML/CSS/MJS pages, branding, and blocks traversal", async () => {
  const server = createHarnessServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const routes = [
      ["/health", 200, "application/json"],
      ["/", 200, "text/html"],
      ["/shell/simulator.css", 200, "text/css"],
      ["/shell/simulator.js", 200, "application/javascript"],
      ["/homura/pages/newtab/nightfall-hearth.xhtml", 200, "text/html"],
      ["/homura/pages/themeforge/theme-forge.xhtml", 200, "text/html"],
      ["/homura/pages/settings/homura-settings.xhtml", 200, "text/html"],
      ["/homura/pages/welcome/homura-welcome.xhtml", 200, "text/html"],
      ["/homura/pages/legal/homura-legal.xhtml", 200, "text/html"],
      ["/homura/pages/scorch/scorch-mode.xhtml", 200, "text/html"],
      ["/homura/shared/ram-core.mjs", 200, "application/javascript"],
      ["/homura/styles/theme-tokens.css", 200, "text/css"],
      ["/homura/styles/dark-flames.css", 200, "text/css"],
      ["/branding/homura-logo.svg", 200, "image/svg+xml"],
      ["/branding/default64.png", 200, "image/png"],
      ["/branding/favicon.ico", 200, "image/x-icon"],
      ["/homura/../../README.md", 404, "text/plain"],
      ["/nonexistent.xhtml", 404, "text/plain"],
    ];

    for (const [route, expectedStatus, expectedTypePrefix] of routes) {
      const resp = await fetch(`${baseUrl}${route}`);
      assert.equal(resp.status, expectedStatus, `Unexpected status for ${route}`);
      assert.ok(
        (resp.headers.get("content-type") || "").startsWith(expectedTypePrefix),
        `Unexpected content-type for ${route}`
      );
      const body = await resp.text();
      if (route === "/") {
        const assetRefs = Array.from(body.matchAll(/(?:href|src)="([^"]+)"/g), (m) => m[1]);
        assert.ok(assetRefs.includes("/shell/simulator.css"), "GET / must reference /shell/simulator.css");
        assert.ok(assetRefs.includes("/shell/simulator.js"), "GET / must reference /shell/simulator.js");
        for (const ref of assetRefs) {
          const resolved = new URL(ref, `${baseUrl}/`);
          const assetResp = await fetch(resolved);
          assert.equal(assetResp.status, 200, `Asset referenced by GET / returned ${assetResp.status}: ${ref}`);
          await assetResp.arrayBuffer();
        }
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Audit: zero leftover un-mocked Welcome to Firefox or telemetry defaults in homura_prefs.js, homura.cfg, homura_policies.json, and UI pages", () => {
  const prefsText = fs.readFileSync(
    path.join(REPO_ROOT, "browser/homura/config/homura_prefs.js"),
    "utf-8"
  );
  const cfgText = fs.readFileSync(
    path.join(REPO_ROOT, "browser/homura/autoconfig/homura.cfg"),
    "utf-8"
  );
  const policiesText = fs.readFileSync(
    path.join(REPO_ROOT, "browser/homura/config/homura_policies.json"),
    "utf-8"
  );
  const policiesDoc = JSON.parse(policiesText);

  const prefs = parsePrefsJs(prefsText);
  const cfgPrefs = parsePrefsJs(cfgText);

  // Zero "Welcome to Firefox" or un-cleared onboarding/telemetry endpoints in prefs or policies
  for (const [label, content] of [
    ["homura_prefs.js", prefsText],
    ["homura_policies.json", policiesText],
  ]) {
    assert.equal(
      /welcome to firefox/i.test(content),
      false,
      `${label} must not contain "Welcome to Firefox"`
    );
    assert.equal(
      /https?:\/\/[^\s"]*(mozilla\.(org|com)|firefox\.com)/i.test(content),
      false,
      `${label} must not reference external Mozilla/Firefox endpoints`
    );
  }

  for (const [key, expectedVal] of [
    ["toolkit.telemetry.enabled", false],
    ["toolkit.telemetry.unified", false],
    ["toolkit.telemetry.server", ""],
    ["datareporting.healthreport.uploadEnabled", false],
    ["datareporting.policy.dataSubmissionEnabled", false],
    ["datareporting.policy.dataSubmissionPolicyBypassNotification", true],
    ["datareporting.policy.firstRunURL", ""],
    ["termsofuse.bypassNotification", true],
    ["browser.preonboarding.enabled", false],
    ["browser.preonboarding.requireAction", false],
    ["browser.preonboarding.screens", "[]"],
    ["browser.aboutwelcome.enabled", false],
    ["trailhead.firstrun.didSeeAboutWelcome", true],
    ["startup.homepage_welcome_url", ""],
    ["startup.homepage_welcome_url.additional", ""],
    ["startup.homepage_override_url", ""],
    ["browser.startup.homepage_override.mstone", "ignore"],
    ["browser.newtabpage.activity-stream.feeds.telemetry", false],
    ["browser.newtabpage.activity-stream.telemetry", false],
    ["browser.ping-centre.telemetry", false],
    ["browser.discovery.enabled", false],
    ["app.normandy.enabled", false],
    ["breakpad.reportURL", ""],
  ]) {
    assert.equal(prefs.get(key), expectedVal, `homura_prefs.js missing override ${key}=${JSON.stringify(expectedVal)}`);
    assert.equal(cfgPrefs.get(key), expectedVal, `homura.cfg missing lock/default ${key}=${JSON.stringify(expectedVal)}`);
  }

  // Verify telemetry/welcome strings in homura_policies.json are strictly suppressed
  const p = policiesDoc.policies;
  assert.equal(p.DisableTelemetry, true);
  assert.equal(p.DisableFirefoxStudies, true);
  assert.equal(p.SkipTermsOfUse, true);
  assert.equal(p.OverrideFirstRunPage, "");
  assert.equal(p.OverridePostUpdatePage, "");
  assert.equal(p.UserMessaging.SkipOnboarding, true);
  assert.equal(p.UserMessaging.WhatsNew, false);
  assert.equal(p.UserMessaging.MoreFromMozilla, false);
  assert.equal(p.UserMessaging.FirefoxLabs, false);
  assert.equal(p.FirefoxSuggest.WebSuggestions, false);
  assert.equal(p.FirefoxSuggest.SponsoredSuggestions, false);
  assert.equal(p.FirefoxSuggest.ImproveSuggest, false);

  // Verify UI pages and simulator shell contain zero Firefox/Mozilla references
  const uiFiles = [
    "browser/homura/pages/newtab/nightfall-hearth.xhtml",
    "browser/homura/pages/themeforge/theme-forge.xhtml",
    "browser/homura/pages/settings/homura-settings.xhtml",
    "browser/homura/pages/welcome/homura-welcome.xhtml",
    "browser/homura/pages/legal/homura-legal.xhtml",
    "browser/homura/pages/scorch/scorch-mode.xhtml",
    "harness/shell/homura-simulator.html",
    "harness/shell/simulator.js",
  ];
  for (const rel of uiFiles) {
    const body = fs.readFileSync(path.join(REPO_ROOT, rel), "utf-8");
    const forbidden = rel.endsWith("homura-legal.xhtml") ? /\bfirefox\b/i : /\b(firefox|mozilla)\b/i;
    assert.equal(forbidden.test(body), false, `Unexpected Firefox/Mozilla reference in ${rel}`);
  }

  // Verify global legal, licensing, privacy, terms & security compliance artifacts
  for (const docName of ["LICENSE", "NOTICE.md", "PRIVACY.md", "TERMS.md", "SECURITY.md"]) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, docName)), `Missing compliance document ${docName}`);
  }
  const privacyDoc = fs.readFileSync(path.join(REPO_ROOT, "PRIVACY.md"), "utf-8");
  for (const endpoint of ["open-meteo.com", "get.geojs.io", "dns.quad9.net", "archive.org", "bing.com/news/search"]) {
    assert.ok(privacyDoc.includes(endpoint), `PRIVACY.md must disclose endpoint ${endpoint}`);
  }
  const termsDoc = fs.readFileSync(path.join(REPO_ROOT, "TERMS.md"), "utf-8");
  assert.ok(/maximum extent permitted by applicable law/i.test(termsDoc));
  assert.equal(cfgPrefs.get("homura.startpage.networkConsentGiven"), false);
});
