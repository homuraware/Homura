import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { integrateGeckoSource } from "../../scripts/integrate_gecko.mjs";
import { buildAllIcons, decodePngRgba, encodePngRgba } from "../../scripts/build_branding_icons.mjs";
import { auditPortableDirectory } from "../../scripts/audit_portable_release.mjs";
import { isNewerVersion } from "../../browser/homura/shared/updater-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function writeMockFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf-8");
}

test("Semantic Gecko Integrator: patches mock mozilla-esr tree cleanly and is idempotent", () => {
  const tmpGecko = fs.mkdtempSync(path.join(os.tmpdir(), "homura-gecko-"));
  try {
    writeMockFile(tmpGecko, "browser/components/moz.build", 'DIRS += [\n    "genai",\n    "pocket",\n    "shopping",\n    "urlbar",\n]\n');
    writeMockFile(tmpGecko, "browser/moz.configure", 'imply_option("MOZ_APP_VENDOR", "Mozilla")\nimply_option("MOZ_NORMANDY", True)\n');
    writeMockFile(tmpGecko, "toolkit/components/telemetry/moz.build", 'DEFINES["EXAMPLE"] = True\n');
    writeMockFile(tmpGecko, "browser/app/profile/firefox.js", 'pref("startup.homepage", "about:home");\n');
    writeMockFile(
      tmpGecko,
      "browser/components/about/AboutRedirector.cpp",
      `static const RedirEntry kRedirMap[] = {\n    {"home", "chrome://browser/content/blanktab.html", 0},\n    {"newtab", "chrome://browser/content/newtab/newtab.html", 0},\n    {"preferences", "chrome://browser/content/preferences/preferences.xhtml", 0},\n};\n`
    );
    writeMockFile(tmpGecko, "browser/base/content/browser-init.js", "var gBrowserInit = {\n  _delayedStartup() {\n  }\n};\n");
    writeMockFile(tmpGecko, "browser/base/content/browser.xhtml", "<html><head><title>Fx</title></head></html>\n");
    writeMockFile(tmpGecko, "dom/webidl/ChromeUtils.webidl", "partial namespace ChromeUtils {\n  Promise<ProcInfo> requestProcInfo();\n};\n");
    writeMockFile(tmpGecko, "dom/base/ChromeUtils.h", "class ChromeUtils {\n  static already_AddRefed<Promise> RequestProcInfo(GlobalObject& aGlobal, ErrorResult& aRv);\n};\n");
    writeMockFile(
      tmpGecko,
      "dom/base/ChromeUtils.cpp",
      '#include "nsMemoryReporterManager.h"\nnamespace mozilla::dom {\n}  // namespace mozilla::dom\n'
    );
    writeMockFile(tmpGecko, "browser/base/content/browser-menubar.inc", '<menubar><menu id="history-menu"><menupopup/></menu></menubar>\n');
    writeMockFile(tmpGecko, "browser/base/content/browser-sets.inc", '<keyset><key id="key_gotoHistory" key="h"/></keyset>\n');
    writeMockFile(tmpGecko, "browser/installer/package-manifest.in", "@BINPATH@/browser/chrome/confused_fox.pdf\n");
    writeMockFile(
      tmpGecko,
      "browser/base/content/browser.js",
      'var gInitialPages = [\n  "about:newtab",\n  "chrome://browser/content/blanktab.html",\n];\n'
    );
    writeMockFile(
      tmpGecko,
      "browser/base/content/utilityOverlay.js",
      'function isBlankPageURL(aURL) {\n  return aURL == "about:blank" || aURL == "chrome://browser/content/blanktab.html";\n}\n'
    );

    const first = integrateGeckoSource(tmpGecko);
    assert.ok(first.every((r) => r.status === "integrated"), JSON.stringify(first));

    const mozBuild = fs.readFileSync(path.join(tmpGecko, "browser/components/moz.build"), "utf-8");
    assert.ok(!mozBuild.includes('"genai"'));
    assert.ok(!mozBuild.includes('"pocket"'));
    assert.ok(mozBuild.includes('"homura"'));

    const aboutCpp = fs.readFileSync(path.join(tmpGecko, "browser/components/about/AboutRedirector.cpp"), "utf-8");
    assert.ok(aboutCpp.includes("nightfall-hearth.xhtml"));
    assert.ok(aboutCpp.includes("homura-settings.xhtml"));
    assert.ok(aboutCpp.includes("theme-forge.xhtml"));

    const browserHtml = fs.readFileSync(path.join(tmpGecko, "browser/base/content/browser.xhtml"), "utf-8");
    assert.ok(browserHtml.includes("dark-flames.css"));

    const chromeCpp = fs.readFileSync(path.join(tmpGecko, "dom/base/ChromeUtils.cpp"), "utf-8");
    assert.ok(chromeCpp.includes("HomuraTrimTabMemory"));
    assert.ok(chromeCpp.includes("HomuraSetStreamingShield"));

    const menubar = fs.readFileSync(path.join(tmpGecko, "browser/base/content/browser-menubar.inc"), "utf-8");
    assert.ok(!menubar.includes("history-menu"));

    const browserJs = fs.readFileSync(path.join(tmpGecko, "browser/base/content/browser.js"), "utf-8");
    assert.ok(browserJs.includes("chrome://homura/content/pages/newtab/nightfall-hearth.xhtml"));
    const utilJs = fs.readFileSync(path.join(tmpGecko, "browser/base/content/utilityOverlay.js"), "utf-8");
    assert.ok(utilJs.includes("chrome://homura/content/pages/newtab/nightfall-hearth.xhtml"));

    const second = integrateGeckoSource(tmpGecko);
    assert.ok(second.every((r) => r.status === "already-integrated"));
  } finally {
    fs.rmSync(tmpGecko, { recursive: true, force: true });
  }
});

test("Branding Icons Builder: supports custom PNG logo + favicon overrides and writes valid multi-size ICO", () => {
  const tmpBrand = fs.mkdtempSync(path.join(os.tmpdir(), "homura-brand-"));
  try {
    // Solid crimson 64x64 custom-logo.png and solid orange 16x16 custom-favicon.png
    const logoPixels = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) {
      logoPixels[i * 4] = 200;
      logoPixels[i * 4 + 1] = 20;
      logoPixels[i * 4 + 2] = 40;
      logoPixels[i * 4 + 3] = 255;
    }
    const favPixels = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) {
      favPixels[i * 4] = 255;
      favPixels[i * 4 + 1] = 140;
      favPixels[i * 4 + 2] = 0;
      favPixels[i * 4 + 3] = 255;
    }

    fs.writeFileSync(path.join(tmpBrand, "custom-logo.png"), encodePngRgba(64, 64, logoPixels));
    fs.writeFileSync(path.join(tmpBrand, "custom-favicon.png"), encodePngRgba(16, 16, favPixels));

    const summary = buildAllIcons(tmpBrand);
    assert.equal(summary.usedCustomLogo, true);
    assert.equal(summary.usedCustomFavicon, true);

    const icoBuf = fs.readFileSync(path.join(tmpBrand, "homura.ico"));
    assert.equal(icoBuf.readUInt16LE(0), 0);
    assert.equal(icoBuf.readUInt16LE(2), 1);
    assert.equal(icoBuf.readUInt16LE(4), 6);

    const decoded16 = decodePngRgba(fs.readFileSync(path.join(tmpBrand, "default16.png")));
    assert.equal(decoded16.rgba[0], 255);
    assert.equal(decoded16.rgba[1], 140);

    const decoded64 = decodePngRgba(fs.readFileSync(path.join(tmpBrand, "default64.png")));
    assert.equal(decoded64.rgba[0], 200);
    assert.equal(decoded64.rgba[1], 20);
  } finally {
    fs.rmSync(tmpBrand, { recursive: true, force: true });
  }
});

test("Updater & Gecko Module Resolution: semver checks and all resource:///modules/homura imports exist in moz.build", () => {
  assert.equal(isNewerVersion("0.2.0", "0.1.0-alpha"), true);
  assert.equal(isNewerVersion("v1.0.0", "0.9.9"), true);
  assert.equal(isNewerVersion("0.1.0", "0.1.0"), false);
  assert.equal(isNewerVersion("0.0.9", "0.1.0"), false);

  const mozBuild = fs.readFileSync(path.join(REPO_ROOT, "browser/homura/moz.build"), "utf-8");
  const expectedResourceTargets = new Set();

  // Base modules flatten into resource://homura/<basename>
  const baseBlock = mozBuild.match(/EXTRA_JS_MODULES\.homura\s*\+=\s*\[([\s\S]*?)\]/)?.[1] || "";
  for (const m of baseBlock.matchAll(/"([^"]+)"/g)) {
    expectedResourceTargets.add(`resource://homura/${path.basename(m[1])}`);
  }
  const actorsBlock = mozBuild.match(/EXTRA_JS_MODULES\.homura\.actors\s*\+=\s*\[([\s\S]*?)\]/)?.[1] || "";
  for (const m of actorsBlock.matchAll(/"([^"]+)"/g)) {
    expectedResourceTargets.add(`resource://homura/actors/${path.basename(m[1])}`);
  }
  const sharedBlock = mozBuild.match(/EXTRA_JS_MODULES\.homura\.shared\s*\+=\s*\[([\s\S]*?)\]/)?.[1] || "";
  for (const m of sharedBlock.matchAll(/"([^"]+)"/g)) {
    expectedResourceTargets.add(`resource://homura/shared/${path.basename(m[1])}`);
  }

  const homuraDir = path.join(REPO_ROOT, "browser/homura");
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(sys\.)?mjs$/.test(entry.name)) {
        const text = fs.readFileSync(full, "utf-8");
        for (const imp of text.matchAll(/resource:\/\/homura\/[^"'\s)]+/g)) {
          assert.ok(
            expectedResourceTargets.has(imp[0]),
            `Import ${imp[0]} in ${path.relative(REPO_ROOT, full)} is not exported in browser/homura/moz.build`
          );
        }
      }
    }
  };
  walk(homuraDir);
});

test("Branding Locale & Portable Assembly: brand.ftl/dtd/properties and set_pe_icon.ps1 enforce Homura identity", () => {
  const localeDir = path.join(REPO_ROOT, "branding/homura/locales/en-US");
  for (const fname of ["brand.ftl", "brand.dtd", "brand.properties"]) {
    const content = fs.readFileSync(path.join(localeDir, fname), "utf-8");
    assert.ok(content.includes("Homura"), `${fname} must brand as Homura`);
    assert.equal(/\b(firefox|mozilla)\b/i.test(content), false, `${fname} must not leak Firefox/Mozilla`);
  }

  const setPeIcon = fs.readFileSync(path.join(REPO_ROOT, "scripts/set_pe_icon.ps1"), "utf-8");
  for (const sym of [
    "BeginUpdateResourceW",
    "UpdateResourceW",
    "EndUpdateResourceW",
    "RT_GROUP_ICON",
    "RT_ICON",
    "StripStaleSecurityDirAndUpdateChecksum",
  ]) {
    assert.ok(setPeIcon.includes(sym), `set_pe_icon.ps1 missing ${sym}`);
  }

  const assemblePs1 = fs.readFileSync(path.join(REPO_ROOT, "scripts/assemble_stage1_portable.ps1"), "utf-8");
  for (const expected of [
    "branding-locale",
    "brandings.ftl",
    "aboutDialog.ftl",
    "override chrome://branding/locale/brand.ftl",
    "override chrome://branding/locale/brand.dtd",
    "override chrome://branding/locale/brand.properties",
    "set_pe_icon.ps1",
    "private_browsing.exe",
    "desktop-launcher",
    "Get-FileHash -Algorithm SHA256",
    "PRIVACY.md",
    "TERMS.md",
  ]) {
    assert.ok(assemblePs1.includes(expected), `assemble_stage1_portable.ps1 missing ${expected}`);
  }

  const ublockSeed = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "browser/homura/config/ublock_seed.json"), "utf-8")
  );
  assert.match(ublockSeed.sha256, /^[a-f0-9]{64}$/i, "ublock_seed.json must pin an explicit SHA-256 checksum");
});

test("Semantic Gecko Integrator: supports checkOnly dry-run and esr140 dom/chrome-webidl signatures", () => {
  const tmpGecko = fs.mkdtempSync(path.join(os.tmpdir(), "homura-esr140-"));
  try {
    writeMockFile(tmpGecko, "browser/components/moz.build", 'DIRS += [\n    "genai",\n    "urlbar",\n]\n');
    writeMockFile(tmpGecko, "toolkit/components/telemetry/moz.build", 'DEFINES["EXAMPLE"] = True\n');
    writeMockFile(tmpGecko, "browser/app/profile/firefox.js", 'pref("browser.ml.enable", true);\n');
    writeMockFile(
      tmpGecko,
      "browser/components/about/AboutRedirector.cpp",
      `static const RedirEntry kRedirMap[] = {\n    {"welcome", "about:blank", nsIAboutModule::ALLOW_SCRIPT},\n    {"settings", "chrome://browser/content/preferences/preferences.xhtml", nsIAboutModule::ALLOW_SCRIPT},\n    {"preferences", "chrome://browser/content/preferences/preferences.xhtml", nsIAboutModule::ALLOW_SCRIPT},\n    {"privatebrowsing", "chrome://browser/content/aboutPrivateBrowsing.html", nsIAboutModule::ALLOW_SCRIPT},\n};\n`
    );
    writeMockFile(tmpGecko, "browser/base/content/browser-init.js", "var gBrowserInit = {\n  _delayedStartup() {\n  }\n};\n");
    writeMockFile(tmpGecko, "browser/base/content/browser.xhtml", "<html><head><title>Fx</title></head></html>\n");
    writeMockFile(tmpGecko, "dom/chrome-webidl/ChromeUtils.webidl", "namespace ChromeUtils {\n  [NewObject]\n  Promise<ParentProcInfoDictionary> requestProcInfo();\n};\n");
    writeMockFile(tmpGecko, "dom/base/ChromeUtils.h", "class ChromeUtils {\n  static already_AddRefed<Promise> RequestProcInfo(GlobalObject& aGlobal,\n                                                   ErrorResult& aRv);\n};\n");
    writeMockFile(tmpGecko, "dom/base/ChromeUtils.cpp", '#include "ChromeUtils.h"\nnamespace mozilla::dom {\n}  // namespace mozilla::dom\n');

    const dry = integrateGeckoSource(tmpGecko, { checkOnly: true });
    assert.ok(dry.some((r) => r.status === "would-integrate"));
    assert.equal(
      fs.readFileSync(path.join(tmpGecko, "dom/chrome-webidl/ChromeUtils.webidl"), "utf-8").includes("homuraTrimTabMemory"),
      false,
      "checkOnly must not mutate files"
    );

    const applied = integrateGeckoSource(tmpGecko);
    assert.ok(applied.some((r) => r.file === "dom/chrome-webidl/ChromeUtils.webidl" && r.status === "integrated"));
    const prefsOut = fs.readFileSync(path.join(tmpGecko, "browser/app/profile/firefox.js"), "utf-8");
    assert.ok(
      prefsOut.indexOf("HOMURA_INTEGRATED") > prefsOut.indexOf('pref("browser.ml.enable", true)'),
      "Homura prefs must be appended after upstream defaults so Homura overrides win"
    );
  } finally {
    fs.rmSync(tmpGecko, { recursive: true, force: true });
  }
});

test("Portable Release Audit Gate: validates clean Homura portable output & rejects Mozilla leaks", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homura-audit-"));
  const appDir = path.join(tmpRoot, "homura");
  try {
    writeMockFile(appDir, "homura.exe", "MZ");
    writeMockFile(appDir, "xul.dll", "MZ");
    writeMockFile(appDir, "application.ini", "[App]\nVendor=Homura\nName=Homura\n");
    writeMockFile(
      appDir,
      "distribution/policies.json",
      JSON.stringify({ policies: { DisableTelemetry: true, DisableFirefoxStudies: true, DisablePocket: true } })
    );
    writeMockFile(tmpRoot, "Launch-Homura-Portable.bat", "@echo off\r\n");
    for (const legalName of ["LICENSE", "NOTICE.md", "PRIVACY.md", "TERMS.md", "SECURITY.md"]) {
      fs.copyFileSync(path.join(REPO_ROOT, legalName), path.join(tmpRoot, legalName));
    }

    const okReport = auditPortableDirectory(appDir, {
      portableRoot: tmpRoot,
      requireLegalRoot: true,
      requireUblock: false,
    });
    assert.equal(okReport.ok, true, JSON.stringify(okReport.errors));

    writeMockFile(appDir, "crashreporter.exe", "MZ");
    const leakReport = auditPortableDirectory(appDir, {
      portableRoot: tmpRoot,
      requireLegalRoot: true,
      requireUblock: false,
    });
    assert.equal(leakReport.ok, false);
    assert.ok(leakReport.errors.some((e) => e.includes("crashreporter.exe")));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("Manifest & Legal Readiness: all browser/homura assets are packaged and HomuraWare docs have no placeholders", () => {
  const jarMn = fs.readFileSync(path.join(REPO_ROOT, "browser/homura/jar.mn"), "utf-8");
  const mozBuild = fs.readFileSync(path.join(REPO_ROOT, "browser/homura/moz.build"), "utf-8");
  const brandJar = fs.readFileSync(path.join(REPO_ROOT, "branding/homura/content/jar.mn"), "utf-8");

  assert.ok(jarMn.includes("homura_ublock_anti_ai.txt"));
  assert.ok(brandJar.includes("about-logo@2x.png"));

  const skipExact = new Set(["config/homura_prefs.js", "config/homura_policies.json"]);
  for (const sub of ["styles", "config", "pages", "components", "modules", "actors", "shared"]) {
    const base = path.join(REPO_ROOT, "browser", "homura", sub);
    const walkCheck = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkCheck(full);
        else {
          const rel = path.relative(path.join(REPO_ROOT, "browser", "homura"), full).replace(/\\/g, "/");
          if (skipExact.has(rel)) continue;
          assert.ok(
            jarMn.includes(rel) || mozBuild.includes(rel),
            `Unregistered browser/homura asset not in jar.mn or moz.build: ${rel}`
          );
        }
      }
    };
    walkCheck(base);
  }

  const mozconfig = fs.readFileSync(path.join(REPO_ROOT, "mozconfig.homura-win64"), "utf-8");
  assert.ok(mozconfig.includes("--target=x86_64-pc-windows-msvc"));
  assert.equal(mozconfig.includes("mingw32"), false);
  assert.equal(mozconfig.includes("--enable-official-branding=no"), false);

  const workflow = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/build-win64-portable.yml"), "utf-8");
  assert.ok(workflow.includes("https://github.com/mozilla-firefox/firefox.git"));
  assert.ok(workflow.includes("audit_portable_release.mjs"));
  assert.ok(workflow.includes("--dry-run"));

  for (const rel of [
    "PRIVACY.md",
    "TERMS.md",
    "NOTICE.md",
    "SECURITY.md",
    "browser/homura/pages/legal/homura-legal.xhtml",
    "browser/homura/modules/HomuraUpdater.sys.mjs",
  ]) {
    const txt = fs.readFileSync(path.join(REPO_ROOT, rel), "utf-8");
    assert.ok(txt.includes("HomuraWare"), `${rel} must attribute HomuraWare`);
    for (const bad of ["[Insert Publisher Legal Name", "security@example.com", "homura-browser/homura"]) {
      assert.equal(txt.includes(bad), false, `${rel} must not contain placeholder "${bad}"`);
    }
  }
});

test("Semantic Gecko Integrator (ESR 153): patches all ESR 153 files cleanly and is idempotent", () => {
  const tmpGecko = fs.mkdtempSync(path.join(os.tmpdir(), "homura-gecko-153-"));
  try {
    writeMockFile(tmpGecko, "browser/components/moz.build", 'DIRS += [\n    "genai",\n    "pocket",\n    "shopping",\n    "urlbar",\n]\n');
    writeMockFile(tmpGecko, "browser/moz.configure", 'imply_option("MOZ_APP_VENDOR", "Mozilla")\nimply_option("MOZ_NORMANDY", True)\n');
    writeMockFile(tmpGecko, "toolkit/components/telemetry/moz.build", 'DEFINES["EXAMPLE"] = True\n');
    writeMockFile(tmpGecko, "browser/app/profile/firefox.js", 'pref("startup.homepage", "about:home");\n');
    writeMockFile(
      tmpGecko,
      "browser/components/about/AboutRedirector.cpp",
      `static const RedirEntry kRedirMap[] = {\n    {"home", "chrome://browser/content/blanktab.html", 0},\n    {"newtab", "chrome://browser/content/newtab/newtab.html", 0},\n    {"preferences", "chrome://browser/content/preferences/preferences.xhtml", 0},\n};\n`
    );
    writeMockFile(tmpGecko, "browser/components/about/components.conf", "pages = [\n    'tabcrashed',\n    'unloads',\n]\n");
    writeMockFile(tmpGecko, "browser/base/content/browser-init.js", "var gBrowserInit = {\n  _delayedStartup() {\n  }\n};\n");
    writeMockFile(tmpGecko, "browser/base/content/browser.xhtml", "<html><head><title>Fx</title></head></html>\n");
    writeMockFile(tmpGecko, "dom/chrome-webidl/ChromeUtils.webidl", "namespace ChromeUtils {\n  Promise<ParentProcInfoDictionary> requestProcInfo();\n};\n");
    writeMockFile(tmpGecko, "dom/base/ChromeUtils.h", "class ChromeUtils {\n  static already_AddRefed<Promise> RequestProcInfo(GlobalObject& aGlobal, ErrorResult& aRv);\n};\n");
    writeMockFile(tmpGecko, "dom/base/ChromeUtils.cpp", '#include "ChromeUtils.h"\nnamespace mozilla::dom {\n}  // namespace mozilla::dom\n');
    writeMockFile(tmpGecko, "browser/base/content/browser-menubar.inc.xhtml", '<menubar><menu id="history-menu"><menupopup><menu id="historyUndoMenu"><menupopup/></menu></menupopup></menu></menubar>\n');
    writeMockFile(tmpGecko, "browser/base/content/browser-sets.inc.xhtml", '<keyset><key id="key_gotoHistory"\n modifiers="accel"/></keyset>\n');
    writeMockFile(tmpGecko, "browser/installer/package-manifest.in", "@BINPATH@/browser/chrome/confused_fox.pdf\n@BINPATH@/pingsender@BIN_SUFFIX@\n");
    writeMockFile(tmpGecko, "browser/base/content/browser-sync.js", 'const { UIState } = ChromeUtils.importESModule(\n  "resource://services-sync/UIState.sys.mjs"\n);\n');
    writeMockFile(tmpGecko, "browser/components/BrowserGlue.sys.mjs", 'ChromeUtils.defineLazyGetter(\n  lazy,\n  "WeaveService",\n  () => Cc["@mozilla.org/weave/service;1"].getService().wrappedJSObject\n);\n');
    writeMockFile(tmpGecko, "browser/components/BrowserComponents.manifest", 'category browser-window-delayed-startup moz-src:///browser/components/genai/LinkPreview.sys.mjs LinkPreview.init\ncategory browser-idle-startup resource:///modules/GenAI.sys.mjs GenAI.init\n');
    writeMockFile(
      tmpGecko,
      "browser/base/content/nsContextMenu.sys.mjs",
      'this.showItem(\n  "context-previewlink",\n  lazy.LinkPreview.shouldShowContextMenu(this)\n);\nlazy.GenAI.buildAskChatMenu(document.getElementById("context-ask-chat"), {\n  browser: this.browser,\n});\nlazy.LinkPreview.handleContextMenuClick(url, this);\n'
    );
    writeMockFile(
      tmpGecko,
      "browser/components/newtab/AboutNewTabRedirector.sys.mjs",
      'class BaseAboutNewTabRedirector {\n  get defaultURL() {\n    return "resource://newtab/prerendered/activity-stream.html";\n  }\n\n  newChannel() {}\n  getChromeURI() {\n    return Services.io.newURI("chrome://browser/content/blanktab.html");\n  }\n}\nexport class AboutNewTabRedirectorParent {\n  newChannel(uri, loadInfo) {\n    let chromeURI = this.getChromeURI(uri);\n    if (uri.spec.startsWith("about:home")) {\n      chromeURI = Services.io.newURI(this.defaultURL);\n    }\n    if (!this.#addonInitialized) {\n      return this.#getSuspendedChannel(resultChannel);\n    }\n    return resultChannel;\n  }\n}\nexport class AboutNewTabRedirectorChild {\n  newChannel(uri, loadInfo) {\n    let pageURI;\n    if (uri.spec.startsWith("about:home")) {\n      pageURI = Services.io.newURI(this.defaultURL);\n    } else {\n      if (lazy.BUILTIN_NEWTAB_ENABLED) {\n        pageURI = Services.io.newURI(this.defaultURL);\n      } else {\n        pageURI = this.getChromeURI(uri);\n      }\n    }\n    return resultChannel;\n  }\n}\n'
    );
    writeMockFile(
      tmpGecko,
      "browser/components/sidebar/sidebar-main.mjs",
      'new Localization(["browser/sidebar.ftl", "preview/genai.ftl"], true);\n  getEntrypointValues(action) {\n    let providerInfo;\n    if (action.view === "viewGenaiChatSidebar") {\n      providerInfo = lazy.GenAI.currentChatProviderInfo;\n      action.tooltiptext = providerInfo.name;\n    }\n  }\n  await lazy.GenAI.buildAskChatMenu(this._contextMenu, {\n    source: "tool",\n  });\n'
    );
    writeMockFile(
      tmpGecko,
      "browser/components/tabbrowser/content/tabgroup-menu.js",
      'ChromeUtils.importESModule(\n  "chrome://browser/content/genai/content/model-optin.mjs",\n  {\n    global: "current",\n  }\n);\n'
    );
    writeMockFile(
      tmpGecko,
      "browser/themes/BuiltInThemeConfig.sys.mjs",
      'export const BuiltInThemeConfig = new Map([\n  [\n    "firefox-compact-light@mozilla.org",\n    {\n      version: "1.3.4",\n    },\n  ],\n  [\n    "firefox-compact-dark@mozilla.org",\n    {\n      version: "1.3.4",\n    },\n  ],\n  [\n    "firefox-alpenglow@mozilla.org",\n    {\n      version: "1.5.3",\n    },\n  ],\n]);\n'
    );
    writeMockFile(
      tmpGecko,
      "toolkit/xre/nsXREDirProvider.cpp",
      '#if defined(XP_MACOSX) || defined(XP_WIN)\n\n  static const char* const sXR = "Mozilla";\n  rv = aFile->AppendNative(nsDependentCString(sXR));\n  NS_ENSURE_SUCCESS(rv, rv);\n\n  static const char* const sExtensions = "Extensions";\n  rv = aFile->AppendNative(nsDependentCString(sExtensions));\n  NS_ENSURE_SUCCESS(rv, rv);\n#endif\n'
    );
    writeMockFile(
      tmpGecko,
      "toolkit/library/moz.build",
      'if CONFIG["OS_ARCH"] == "WINNT":\n    OS_LIBS += [\n        "ole32",\n        "version",\n    ]\n'
    );

    const first = integrateGeckoSource(tmpGecko);
    assert.ok(first.every((r) => r.status === "integrated"), JSON.stringify(first));
    assert.ok(fs.readFileSync(path.join(tmpGecko, "browser/components/about/components.conf"), "utf-8").includes("'themeforge'"));
    const menubar153 = fs.readFileSync(path.join(tmpGecko, "browser/base/content/browser-menubar.inc.xhtml"), "utf-8");
    assert.ok(menubar153.includes('<menu id="history-menu" hidden="true">'));
    assert.ok(menubar153.includes('id="historyUndoMenu"'));
    assert.ok(fs.readFileSync(path.join(tmpGecko, "toolkit/xre/nsXREDirProvider.cpp"), "utf-8").includes('"HomuraWare"'));
    assert.ok(fs.readFileSync(path.join(tmpGecko, "toolkit/library/moz.build"), "utf-8").includes('"synchronization"'));
    assert.ok(!fs.readFileSync(path.join(tmpGecko, "browser/themes/BuiltInThemeConfig.sys.mjs"), "utf-8").includes("firefox-alpenglow"));
    assert.ok(!fs.readFileSync(path.join(tmpGecko, "browser/installer/package-manifest.in"), "utf-8").includes("pingsender"));

    const second = integrateGeckoSource(tmpGecko);
    assert.ok(second.every((r) => r.status === "already-integrated"));
  } finally {
    fs.rmSync(tmpGecko, { recursive: true, force: true });
  }
});
