#!/usr/bin/env node
/**
 * Semantic, idempotent Gecko source integrator for Homura (Path 3).
 * Locates upstream anchors in a mozilla-esr / gecko-dev checkout so builds
 * survive minor upstream line-number shifts without brittle patch rejections.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MARKER = "HOMURA_INTEGRATED";

function editFile(geckoDir, relPath, transformFn, required = true, checkOnly = false) {
  const fullPath = path.join(geckoDir, relPath);
  if (!fs.existsSync(fullPath)) {
    if (required) throw new Error(`Required upstream Gecko file missing: ${relPath}`);
    return { file: relPath, status: "skipped-missing" };
  }
  const original = fs.readFileSync(fullPath, "utf-8");
  if (original.includes(MARKER)) {
    return { file: relPath, status: "already-integrated" };
  }
  const updated = transformFn(original);
  if (updated === original) {
    if (required) throw new Error(`Failed to locate integration anchor in ${relPath}`);
    return { file: relPath, status: "anchor-not-matched" };
  }
  if (!checkOnly) {
    fs.writeFileSync(fullPath, updated, "utf-8");
  }
  return { file: relPath, status: checkOnly ? "would-integrate" : "integrated" };
}

function editFirstExistingFile(geckoDir, relPaths, transformFn, required = true, checkOnly = false) {
  for (const relPath of relPaths) {
    if (fs.existsSync(path.join(geckoDir, relPath))) {
      return editFile(geckoDir, relPath, (src) => transformFn(src, relPath), required, checkOnly);
    }
  }
  if (required) {
    throw new Error(`Required upstream Gecko file missing (tried: ${relPaths.join(", ")})`);
  }
  return { file: relPaths[0], status: "skipped-missing" };
}

/**
 * Integrate all Homura compile-time & chrome hooks into `geckoDir`.
 * @param {string} geckoDir
 * @param {{prefsText?: string, checkOnly?: boolean}} [options]
 */
export function integrateGeckoSource(geckoDir, options = {}) {
  const checkOnly = Boolean(options.checkOnly);
  const results = [];

  // 1. Strip AI, Pocket, Shopping and register browser/components/homura
  results.push(
    editFile(geckoDir, "browser/components/moz.build", (src) => {
      let out = src
        .replace(/^\s*"genai",?\r?\n/gm, "")
        .replace(/^\s*"pocket",?\r?\n/gm, "")
        .replace(/^\s*"shopping",?\r?\n/gm, "");
      if (!out.includes('"homura"')) {
        out = out.replace(/("urlbar",?)/, `# ${MARKER}\n    "homura",\n    $1`);
      }
      return out;
    }, true, checkOnly)
  );

  // 2. Compile-time Telemetry / Glean disabling flags
  results.push(
    editFile(geckoDir, "toolkit/components/telemetry/moz.build", (src) => {
      return `# ${MARKER}: Disable Glean/Telemetry uploads at compile time\nDEFINES["MOZ_HOMURA_ZERO_TELEMETRY"] = True\nDEFINES["MOZ_GLEAN_DISABLED"] = True\n\n${src}`;
    }, true, checkOnly)
  );

  // 3. Append Homura default compile-time prefs to firefox.js so they override upstream defaults
  results.push(
    editFile(geckoDir, "browser/app/profile/firefox.js", (src) => {
      const prefsBlock =
        options.prefsText ||
        `// ${MARKER}\npref("homura.fork.active", true);\npref("browser.ml.enable", false);\npref("places.history.enabled", false);\n`;
      return `${src}\n\n// ${MARKER}\n${prefsBlock}\n`;
    }, true, checkOnly)
  );

  // 4. Register about:themeforge & route about:home / about:newtab / about:settings / about:privatebrowsing
  results.push(
    editFile(geckoDir, "browser/components/about/AboutRedirector.cpp", (src) => {
      let out = src
        .replace(
          /("chrome:\/\/browser\/content\/aboutwelcome\/aboutwelcome\.html")/g,
          `"chrome://homura/content/pages/welcome/homura-welcome.xhtml"`
        )
        .replace(
          /("home",[\s\S]{0,60}?)"chrome:\/\/[^"]+"/,
          `$1"chrome://homura/content/pages/newtab/nightfall-hearth.xhtml"`
        )
        .replace(
          /("newtab",[\s\S]{0,60}?)"chrome:\/\/[^"]+"/,
          `$1"chrome://homura/content/pages/newtab/nightfall-hearth.xhtml"`
        )
        .replace(
          /("preferences",[\s\S]{0,60}?)"chrome:\/\/[^"]+"/,
          `$1"chrome://homura/content/pages/settings/homura-settings.xhtml"`
        )
        .replace(
          /("settings",[\s\S]{0,60}?)"chrome:\/\/[^"]+"/,
          `$1"chrome://homura/content/pages/settings/homura-settings.xhtml"`
        )
        .replace(
          /("privatebrowsing",[\s\S]{0,60}?)"chrome:\/\/[^"]+"/,
          `$1"chrome://homura/content/pages/scorch/scorch-mode.xhtml"`
        )
        .replace(
          /("welcome",[\s\S]{0,60}?)"about:blank"/,
          `$1"chrome://homura/content/pages/welcome/homura-welcome.xhtml"`
        );

      const childFlag = out.includes("URI_CAN_LOAD_IN_CHILD")
        ? "nsIAboutModule::URI_CAN_LOAD_IN_CHILD"
        : "nsIAboutModule::URI_CAN_LOAD_IN_PRIVILEGEDABOUT_PROCESS | nsIAboutModule::URI_MUST_LOAD_IN_CHILD";
      const homuraEntries = [
        ['"themeforge"', '{"themeforge", "chrome://homura/content/pages/themeforge/theme-forge.xhtml", nsIAboutModule::ALLOW_SCRIPT | nsIAboutModule::IS_SECURE_CHROME_UI},'],
        ['"settings"', '{"settings", "chrome://homura/content/pages/settings/homura-settings.xhtml", nsIAboutModule::ALLOW_SCRIPT | nsIAboutModule::IS_SECURE_CHROME_UI},'],
        ['"ember"', `{"ember", "chrome://homura/content/pages/arcade/ember-arcade.xhtml", nsIAboutModule::URI_SAFE_FOR_UNTRUSTED_CONTENT | ${childFlag} | nsIAboutModule::ALLOW_SCRIPT},`],
        ['"timetravel"', `{"timetravel", "chrome://homura/content/pages/timetravel/time-travel.xhtml", nsIAboutModule::URI_SAFE_FOR_UNTRUSTED_CONTENT | ${childFlag} | nsIAboutModule::ALLOW_SCRIPT},`],
        ['"welcome"', `{"welcome", "chrome://homura/content/pages/welcome/homura-welcome.xhtml", nsIAboutModule::URI_SAFE_FOR_UNTRUSTED_CONTENT | ${childFlag} | nsIAboutModule::ALLOW_SCRIPT},`],
        ['"thanks"', `{"thanks", "chrome://homura/content/pages/welcome/homura-welcome.xhtml", nsIAboutModule::URI_SAFE_FOR_UNTRUSTED_CONTENT | ${childFlag} | nsIAboutModule::ALLOW_SCRIPT},`],
        ['"legal"', `{"legal", "chrome://homura/content/pages/legal/homura-legal.xhtml", nsIAboutModule::URI_SAFE_FOR_UNTRUSTED_CONTENT | ${childFlag} | nsIAboutModule::ALLOW_SCRIPT},`],
        ['"scorch"', `{"scorch", "chrome://homura/content/pages/scorch/scorch-mode.xhtml", nsIAboutModule::URI_SAFE_FOR_UNTRUSTED_CONTENT | ${childFlag} | nsIAboutModule::ALLOW_SCRIPT},`],
      ];

      const mapMatch = out.match(/(?:static\s+)?(?:const\s+|constexpr\s+)?RedirEntry\s+kRedirMap\[\]\s*=\s*\{/);
      if (mapMatch) {
        const missingLines = homuraEntries
          .filter(([key]) => !out.includes(key))
          .map(([, line]) => `    ${line}`);
        out = out.replace(
          mapMatch[0],
          `${mapMatch[0]}\n    // ${MARKER}${missingLines.length ? "\n" + missingLines.join("\n") : ""}`
        );
      }
      out = out.replace(
        /if\s*\(path\.EqualsLiteral\("welcome"\)\)\s*\{[\s\S]*?url\.AssignASCII\(ABOUT_HOME_URL\);\s*\}\s*\}/m,
        `if (path.EqualsLiteral("welcome")) {\n        url.AssignASCII(ABOUT_WELCOME_CHROME_URL);\n      }`
      );
      return out;
    }, true, checkOnly)
  );
  if (fs.existsSync(path.join(geckoDir, "browser/components/about/components.conf"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/components/about/components.conf",
        (src) => {
          const extras = ["themeforge", "ember", "timetravel", "thanks", "legal", "scorch"]
            .filter((name) => !src.includes(`'${name}'`))
            .map((name) => `    '${name}',`);
          if (!extras.length) return src;
          return src.replace(
            /(\s*'tabcrashed',?\r?\n)/,
            `$1    # ${MARKER}\n${extras.join("\n")}\n`
          );
        },
        false,
        checkOnly
      )
    );
  }

  // 5. Boot HomuraBootstrap inside browser-init.js
  results.push(
    editFile(geckoDir, "browser/base/content/browser-init.js", (src) => {
      const hook = `\n    // ${MARKER}\n    try {\n      const { HomuraBootstrap } = ChromeUtils.importESModule("resource:///modules/homura/HomuraBootstrap.sys.mjs");\n      HomuraBootstrap.initWindow(window);\n    } catch (ex) { console.error("HomuraBootstrap init failed:", ex); }\n`;
      if (/_delayedStartup\s*\([^)]*\)\s*\{/.test(src)) {
        return src.replace(/(_delayedStartup\s*\([^)]*\)\s*\{)/, `$1${hook}`);
      }
      if (/onLoad\s*\([^)]*\)\s*\{/.test(src)) {
        return src.replace(/(onLoad\s*\([^)]*\)\s*\{)/, `$1${hook}`);
      }
      return src;
    }, true, checkOnly)
  );

  // 6. Link dark-flames.css inside browser.xhtml
  results.push(
    editFile(geckoDir, "browser/base/content/browser.xhtml", (src) => {
      const linkTag = `  <!-- ${MARKER} -->\n  <link rel="stylesheet" href="chrome://homura/content/styles/dark-flames.css"/>\n`;
      return src.replace("</head>", `${linkTag}</head>`);
    }, true, checkOnly)
  );

  // 7. Expose C++ Thermal Memory & Streaming Shield ChromeUtils hooks (supports esr140 dom/chrome-webidl and mock dom/webidl)
  results.push(
    editFirstExistingFile(
      geckoDir,
      ["dom/chrome-webidl/ChromeUtils.webidl", "dom/webidl/ChromeUtils.webidl"],
      (src) => {
        const retType = /\bundefined\s+/m.test(src) || !/\bvoid\s+/m.test(src) ? "undefined" : "void";
        const webidlDecls = `\n  // ${MARKER}\n  [Throws]\n  ${retType} homuraTrimTabMemory(unsigned long long aProcessId, boolean aAggressive);\n  [ChromeOnly]\n  ${retType} homuraSetStreamingShield(any aWindow, boolean aShielded);\n`;
        return src.replace(
          /(Promise<[^>]+>\s+requestProcInfo\([^)]*\);)/,
          `$1${webidlDecls}`
        );
      },
      true,
      checkOnly
    )
  );

  results.push(
    editFile(geckoDir, "dom/base/ChromeUtils.h", (src) => {
      const decls = `\n  // ${MARKER}\n  static void HomuraTrimTabMemory(GlobalObject& aGlobal, uint64_t aProcessId, bool aAggressive, ErrorResult& aRv);\n  static void HomuraSetStreamingShield(GlobalObject& aGlobal, JS::Handle<JS::Value> aWindow, bool aShielded);\n`;
      return src.replace(
        /(RequestProcInfo\([\s\S]*?\);)/,
        `$1${decls}`
      );
    }, true, checkOnly)
  );

  results.push(
    editFile(geckoDir, "dom/base/ChromeUtils.cpp", (src) => {
      let out = src;
      const includeTargets = ['#include "ChromeUtils.h"', '#include "nsMemoryReporterManager.h"'];
      for (const inc of includeTargets) {
        if (out.includes(inc)) {
          const extras = [];
          if (!out.includes('#include "imgLoader.h"')) extras.push('#include "imgLoader.h"');
          if (!out.includes('#include "nsIMemoryReporter.h"')) extras.push('#include "nsIMemoryReporter.h"');
          if (!out.includes('#include "nsServiceManagerUtils.h"')) extras.push('#include "nsServiceManagerUtils.h"');
          if (extras.length) {
            out = out.replace(inc, `${inc}\n${extras.join("\n")}`);
          }
          break;
        }
      }
      const impl = `\n// ${MARKER}\nvoid ChromeUtils::HomuraTrimTabMemory(GlobalObject& aGlobal, uint64_t aProcessId, bool aAggressive, ErrorResult& aRv) {\n  (void)aGlobal;\n  (void)aProcessId;\n  (void)aRv;\n  imgLoader::ClearCache();\n  if (aAggressive) {\n    if (nsCOMPtr<nsIMemoryReporterManager> mgr = do_GetService("@mozilla.org/memory-reporter-manager;1")) {\n      (void)mgr->MinimizeMemoryUsage(nullptr);\n    }\n  }\n}\n\nvoid ChromeUtils::HomuraSetStreamingShield(GlobalObject& aGlobal, JS::Handle<JS::Value> aWindow, bool aShielded) {\n  (void)aGlobal;\n  (void)aWindow;\n  (void)aShielded;\n}\n`;
      return out.replace(/(\}\s*\/\/\s*namespace mozilla::dom)/, `${impl}\n$1`);
    }, true, checkOnly)
  );

  // 8. Remove History menu, Ctrl+H hotkey, upstream confused_fox artwork, and imply HomuraWare vendor in browser/moz.configure
  results.push(
    editFile(
      geckoDir,
      "browser/moz.configure",
      (src) => {
        let out = src
          .replace(/imply_option\("MOZ_APP_VENDOR",\s*"Mozilla"\)/g, `# ${MARKER}\nimply_option("MOZ_APP_VENDOR", "HomuraWare")`)
          .replace(/imply_option\("MOZ_SERVICES_HEALTHREPORT",\s*True\)/g, 'imply_option("MOZ_SERVICES_HEALTHREPORT", False)')
          .replace(/imply_option\("MOZ_SERVICES_SYNC",\s*True\)/g, 'imply_option("MOZ_SERVICES_SYNC", False)')
          .replace(/imply_option\("MOZ_NORMANDY",\s*True\)/g, 'imply_option("MOZ_NORMANDY", False)');
        if (out !== src && !out.includes(MARKER)) out = `# ${MARKER}\n` + out;
        return out;
      },
      false,
      checkOnly
    )
  );
  results.push(
    editFirstExistingFile(
      geckoDir,
      ["browser/base/content/browser-menubar.inc.xhtml", "browser/base/content/browser-menubar.inc"],
      (src, relPath) => {
        if (!src.includes('id="history-menu"')) return src;
        if (relPath.endsWith(".xhtml")) {
          const hiddenMenu = src.replace(
            /<menu\s+id="history-menu"(?![^>]*hidden=)/,
            `<menu id="history-menu" hidden="true"`
          );
          return `<!-- ${MARKER} -->\n${hiddenMenu}`;
        }
        return `<!-- ${MARKER} -->\n` + src.replace(/<menu\s+id="history-menu"[\s\S]*?<\/menu>/m, "");
      },
      false,
      checkOnly
    )
  );
  results.push(
    editFirstExistingFile(
      geckoDir,
      ["browser/base/content/browser-sets.inc.xhtml", "browser/base/content/browser-sets.inc"],
      (src) => {
        if (!src.includes('id="key_gotoHistory"')) return src;
        return `<!-- ${MARKER} -->\n` + src.replace(/<key\s+id="key_gotoHistory"[\s\S]*?\/>/m, "");
      },
      false,
      checkOnly
    )
  );
  results.push(
    editFile(
      geckoDir,
      "browser/installer/package-manifest.in",
      (src) =>
        `; ${MARKER}\n` +
        src
          .replace(/^.*confused_fox\.pdf.*\r?\n/gm, "")
          .replace(/^.*pingsender.*\r?\n/gm, ""),
      false,
      checkOnly
    )
  );

  // 9. Keep toolkit.telemetry.enabled locked false across unofficial/default channels & guard UIState when MOZ_SERVICES_SYNC is disabled
  if (fs.existsSync(path.join(geckoDir, "modules/libpref/Preferences.cpp"))) {
    results.push(
      editFile(
        geckoDir,
        "modules/libpref/Preferences.cpp",
        (src) =>
          src.replace(
            /#\s*ifndef\s+MOZILLA_OFFICIAL[\s\S]*?if\s*\(channel\.EqualsLiteral\("default"\)\)\s*\{\s*return true;\s*\}\s*#\s*endif/m,
            `// ${MARKER}: Keep default/unofficial builds telemetry-free\n#  if 0\n  if (channel.EqualsLiteral("default")) {\n    return true;\n  }\n#  endif`
          ),
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "toolkit/components/telemetry/app/TelemetryControllerBase.sys.mjs"))) {
    results.push(
      editFile(
        geckoDir,
        "toolkit/components/telemetry/app/TelemetryControllerBase.sys.mjs",
        (src) =>
          src.replace(
            /if\s*\(!AppConstants\.MOZILLA_OFFICIAL\)\s*\{\s*\/\/[^\n]*\r?\n\s*prereleaseChannels\.push\("default"\);\s*\}/m,
            `// ${MARKER}: Do not enable telemetry on default channel`
          ),
        false,
        checkOnly
      )
    );
  }
  for (const syncConsumer of ["browser/components/aboutlogins/AboutLoginsParent.sys.mjs", "browser/components/AccountsGlue.sys.mjs"]) {
    if (fs.existsSync(path.join(geckoDir, syncConsumer))) {
      results.push(
        editFile(
          geckoDir,
          syncConsumer,
          (src) => {
            if (!src.includes('"resource://services-sync/UIState.sys.mjs"')) return src;
            const removed = src.replace(/^\s*UIState:\s*"resource:\/\/services-sync\/UIState\.sys\.mjs",?\r?\n/m, "");
            const stub = `\n// ${MARKER}\nChromeUtils.defineLazyGetter(lazy, "UIState", () => {\n  try {\n    return ChromeUtils.importESModule("resource://services-sync/UIState.sys.mjs").UIState;\n  } catch {\n    return { ON_UPDATE: "sync-ui-state:update", STATUS_NOT_CONFIGURED: "not_configured", STATUS_LOGIN_FAILED: "login_failed", STATUS_NOT_VERIFIED: "not_verified", STATUS_SIGNED_IN: "signed_in", get: () => ({ status: "not_configured", syncEnabled: false }), isReady: () => false };\n  }\n});\n`;
            return removed.replace(/(ChromeUtils\.defineESModuleGetters\(lazy,\s*\{[\s\S]*?\}\);)/, `$1${stub}`);
          },
          false,
          checkOnly
        )
      );
    }
  }
  if (fs.existsSync(path.join(geckoDir, "browser/base/content/browser-sync.js"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/base/content/browser-sync.js",
        (src) => {
          const re = /const\s+\{\s*UIState\s*\}\s*=\s*ChromeUtils\.importESModule\(\s*"resource:\/\/services-sync\/UIState\.sys\.mjs"\s*\);/m;
          if (!re.test(src)) return src;
          return src.replace(
            re,
            `// ${MARKER}: Sync modules are omitted when MOZ_SERVICES_SYNC is disabled\nlet UIState;\ntry {\n  ({ UIState } = ChromeUtils.importESModule("resource://services-sync/UIState.sys.mjs"));\n} catch {\n  UIState = { ON_UPDATE: "sync-ui-state:update", STATUS_NOT_CONFIGURED: "not_configured", STATUS_LOGIN_FAILED: "login_failed", STATUS_NOT_VERIFIED: "not_verified", STATUS_SIGNED_IN: "signed_in", get: () => ({ status: "not_configured", syncEnabled: false }), isReady: () => false };\n}`
          );
        },
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "browser/components/BrowserGlue.sys.mjs"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/components/BrowserGlue.sys.mjs",
        (src) => {
          const re = /ChromeUtils\.defineLazyGetter\(\s*lazy,\s*"WeaveService",\s*\(\)\s*=>\s*Cc\["@mozilla\.org\/weave\/service;1"\]\.getService\(\)\.wrappedJSObject\s*\);/m;
          if (!re.test(src)) return src;
          return src.replace(
            re,
            `// ${MARKER}: Sync service is omitted when MOZ_SERVICES_SYNC is disabled\nChromeUtils.defineLazyGetter(lazy, "WeaveService", () => {\n  try {\n    return Cc["@mozilla.org/weave/service;1"].getService().wrappedJSObject;\n  } catch {\n    return { enabled: false, init() {}, whenLoaded: async () => {} };\n  }\n});`
          );
        },
        false,
        checkOnly
      )
    );
  }

  // 10. Treat Nightfall Hearth start page URI as a blank initial page and route about:home / about:newtab
  if (fs.existsSync(path.join(geckoDir, "browser/base/content/browser.js"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/base/content/browser.js",
        (src) => {
          let out = src.replace(
            /(var\s+gInitialPages\s*=\s*\[[\s\S]*?)"chrome:\/\/browser\/content\/blanktab\.html",?/,
            `$1"chrome://browser/content/blanktab.html",\n  // ${MARKER}: Keep URL bar empty on Nightfall Hearth start page\n  "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml",`
          );
          out = out.replace(
            /(location\s*==\s*"chrome:\/\/browser\/content\/blanktab\.html"\s*\|\|)/,
            `$1\n      location == "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml" ||`
          );
          out = out.replace(
            /^(\s*)SaveToPocket\.onLocationChange\(window\);/m,
            `$1try { SaveToPocket.onLocationChange(window); } catch { /* Homura strips pocket */ }`
          );
          return out;
        },
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "browser/base/content/utilityOverlay.js"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/base/content/utilityOverlay.js",
        (src) =>
          src.replace(
            /(aURL\s*==\s*"chrome:\/\/browser\/content\/blanktab\.html")/,
            `$1 ||\n    // ${MARKER}: Treat Nightfall Hearth as blank start/newtab URL\n    aURL == "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml"`
          ),
        false,
        checkOnly
      )
    );
  }

  // 11. Strip stripped-module crashes (GenAI, Pocket, LinkPreview) and route AboutNewTabRedirector -> Nightfall Hearth
  if (fs.existsSync(path.join(geckoDir, "browser/components/BrowserComponents.manifest"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/components/BrowserComponents.manifest",
        (src) => {
          let out = src
            .replace(/^category\s+browser-before-ui-startup\s+chrome:\/\/pocket\/content\/SaveToPocket\.sys\.mjs[^\r\n]*/gm, (m) => `# ${MARKER}\n# ${m}`)
            .replace(/^category\s+browser-window-delayed-startup\s+moz-src:\/\/\/browser\/components\/genai\/LinkPreview\.sys\.mjs[^\r\n]*/gm, (m) => `# ${MARKER}\n# ${m}`)
            .replace(/^category\s+browser-idle-startup\s+resource:\/\/\/modules\/GenAI\.sys\.mjs[^\r\n]*/gm, (m) => `# ${MARKER}\n# ${m}`);
          if (out !== src && !out.includes(MARKER)) out = `# ${MARKER}\n${out}`;
          return out;
        },
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "browser/base/content/nsContextMenu.sys.mjs"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/base/content/nsContextMenu.sys.mjs",
        (src) => {
          let out = src.replace(
            /this\.showItem\(\s*"context-previewlink",\s*lazy\.LinkPreview\.shouldShowContextMenu\(this\)\s*\);/m,
            `// ${MARKER}\n    let showLinkPreview = false;\n    try { showLinkPreview = lazy.LinkPreview.shouldShowContextMenu(this); } catch { showLinkPreview = false; }\n    this.showItem("context-previewlink", showLinkPreview);`
          );
          out = out.replace(
            /lazy\.GenAI\.buildAskChatMenu\(\s*document\.getElementById\("context-ask-chat"\),\s*(?:this|\{[\s\S]*?\})\s*\);/m,
            (m) => `try {\n      ${m}\n    } catch {\n      this.showItem("context-ask-chat", false);\n    }`
          );
          out = out.replace(
            /lazy\.LinkPreview\.handleContextMenuClick\([^)]*\);/m,
            (m) => `try {\n      ${m}\n    } catch {\n      // Homura strips genai LinkPreview at compile time\n    }`
          );
          return out;
        },
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "browser/components/newtab/AboutNewTabRedirector.sys.mjs"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/components/newtab/AboutNewTabRedirector.sys.mjs",
        (src) => {
          let out = src.replace(
            /(get\s+defaultURL\(\)\s*\{)[\s\S]*?(\n  \}\n\n  newChannel\(\))/m,
            `$1\n    // ${MARKER}: Route about:home and about:newtab to Nightfall Hearth\n    return "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml";$2`
          );
          out = out.replace(
            /(getChromeURI\(\)\s*\{\s*)return Services\.io\.newURI\("chrome:\/\/browser\/content\/blanktab\.html"\);(\s*\})/m,
            `$1return Services.io.newURI("chrome://homura/content/pages/newtab/nightfall-hearth.xhtml");$2`
          );
          out = out.replace(
            /let\s+chromeURI\s*=\s*this\.getChromeURI\(uri\);\s*if\s*\([\s\S]*?\)\s*\{\s*chromeURI\s*=\s*Services\.io\.newURI\(this\.defaultURL\);\s*\}/m,
            `let chromeURI = Services.io.newURI(this.defaultURL);`
          );
          out = out.replace(
            /\r?\n\s*if\s*\((?:AppConstants\.BROWSER_NEWTAB_AS_ADDON\s*&&\s*)?!this\.#addonInitialized\)\s*\{\s*return this\.#getSuspendedChannel\(resultChannel\);\s*\}/m,
            ""
          );
          out = out.replace(
            /let\s+pageURI;\s*if\s*\(uri\.spec\.startsWith\("about:home"\)\)[\s\S]*?pageURI\s*=\s*this\.getChromeURI\(uri\);\s*\}\s*\}/m,
            `AboutHomeStartupCacheChild.disqualifyCache();\n    let pageURI = Services.io.newURI(this.defaultURL);`
          );
          return out;
        },
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "browser/components/sidebar/sidebar-main.mjs"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/components/sidebar/sidebar-main.mjs",
        (src) => {
          let out = src.replace(
            /(\["browser\/sidebar\.ftl"),\s*"preview\/genai\.ftl"(\])/,
            `$1$2`
          );
          out = out.replace(
            /(\s*(?:entrypointTemplate|getEntrypointValues)\(action\)\s*\{)\s*let providerInfo;\s*if\s*\(action\.view\s*===\s*"viewGenaiChatSidebar"\)\s*\{[\s\S]*?action\.tooltiptext\s*=\s*providerInfo\.name;\s*\}/m,
            `$1\n    // ${MARKER}\n    if (action.view === "viewGenaiChatSidebar") {\n      return null;\n    }`
          );
          out = out.replace(
            /await\s+lazy\.GenAI\.buildAskChatMenu\([\s\S]*?\}\);/m,
            (m) => `try {\n          ${m}\n        } catch {\n          // Homura strips GenAI sidebar integration at compile time\n        }`
          );
          return out;
        },
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "browser/components/tabbrowser/content/tabgroup-menu.js"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/components/tabbrowser/content/tabgroup-menu.js",
        (src) => {
          const re = /ChromeUtils\.importESModule\(\s*"chrome:\/\/browser\/content\/genai\/content\/model-optin\.mjs",\s*\{\s*global:\s*"current",?\s*\}\s*\);/m;
          if (!re.test(src)) return src;
          return src.replace(
            re,
            `// ${MARKER}\n  try {\n    ChromeUtils.importESModule("chrome://browser/content/genai/content/model-optin.mjs", {\n      global: "current",\n    });\n  } catch {\n    // Homura strips genai module at compile time\n  }`
          );
        },
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "browser/themes/BuiltInThemeConfig.sys.mjs"))) {
    results.push(
      editFile(
        geckoDir,
        "browser/themes/BuiltInThemeConfig.sys.mjs",
        (src) => {
          let out = src
            .replace(/\s*\[\s*"firefox-compact-light@mozilla\.org",[\s\S]*?\n  \],?/m, "")
            .replace(/\s*\[\s*"firefox-alpenglow@mozilla\.org",[\s\S]*?\n  \],?/m, "");
          if (out !== src && !out.includes(MARKER)) {
            out = `// ${MARKER}: Hide unused upstream themes from add-ons manager\n${out}`;
          }
          return out;
        },
        false,
        checkOnly
      )
    );
  }

  // 12. Isolate Windows per-user extension path (HomuraWare\Extensions) and ensure Windows synchronization lib links cleanly
  if (fs.existsSync(path.join(geckoDir, "toolkit/xre/nsXREDirProvider.cpp"))) {
    results.push(
      editFile(
        geckoDir,
        "toolkit/xre/nsXREDirProvider.cpp",
        (src) =>
          src.replace(
            /#if defined\(XP_MACOSX\)\s*\|\|\s*defined\(XP_WIN\)\s+static const char\* const sXR = "Mozilla";\s+rv = aFile->AppendNative\(nsDependentCString\(sXR\)\);\s+NS_ENSURE_SUCCESS\(rv, rv\);\s+static const char\* const sExtensions = "Extensions";\s+rv = aFile->AppendNative\(nsDependentCString\(sExtensions\)\);\s+NS_ENSURE_SUCCESS\(rv, rv\);/m,
            `// ${MARKER}: Isolate Windows user extension scan from %APPDATA%\\Mozilla\\Extensions\n#if defined(XP_MACOSX)\n\n  static const char* const sXR = "Mozilla";\n  rv = aFile->AppendNative(nsDependentCString(sXR));\n  NS_ENSURE_SUCCESS(rv, rv);\n\n  static const char* const sExtensions = "Extensions";\n  rv = aFile->AppendNative(nsDependentCString(sExtensions));\n  NS_ENSURE_SUCCESS(rv, rv);\n\n#elif defined(XP_WIN)\n\n  static const char* const sXR = "HomuraWare";\n  rv = aFile->AppendNative(nsDependentCString(sXR));\n  NS_ENSURE_SUCCESS(rv, rv);\n\n  static const char* const sExtensions = "Extensions";\n  rv = aFile->AppendNative(nsDependentCString(sExtensions));\n  NS_ENSURE_SUCCESS(rv, rv);`
          ),
        false,
        checkOnly
      )
    );
  }
  if (fs.existsSync(path.join(geckoDir, "toolkit/library/moz.build"))) {
    results.push(
      editFile(
        geckoDir,
        "toolkit/library/moz.build",
        (src) => {
          const re = /(if CONFIG\["OS_ARCH"\] == "WINNT":[\s\S]*?"ole32",)(\r?\n\s*"version",)/m;
          if (!re.test(src) || src.includes('"synchronization"')) return src;
          return src.replace(re, `$1\n        # ${MARKER}\n        "synchronization",$2`);
        },
        false,
        checkOnly
      )
    );
  }

  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const idx = process.argv.indexOf("--gecko-dir");
  const geckoDir = idx !== -1 ? process.argv[idx + 1] : null;
  const checkOnly = process.argv.includes("--check");
  if (!geckoDir) {
    console.error("Usage: node scripts/integrate_gecko.mjs --gecko-dir <path> [--check]");
    process.exit(2);
  }
  const prefsPath = path.resolve(path.dirname(process.argv[1]), "../browser/homura/config/homura_prefs.js");
  const prefsText = fs.existsSync(prefsPath) ? fs.readFileSync(prefsPath, "utf-8") : undefined;
  const summary = integrateGeckoSource(path.resolve(geckoDir), { prefsText, checkOnly });
  console.log(JSON.stringify(summary, null, 2));
}
