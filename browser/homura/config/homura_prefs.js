// Homura Browser — Hardened Runtime Preferences (AutoConfig / Profile Defaults)
// Zero AI, Zero Telemetry, Zero History, Thermal RAM Defaults, Streaming-Safe Fortress

// === 1. Zero AI & Zero Local WebNN Inference ===
pref("browser.ml.enable", false);
pref("browser.ml.chat.enabled", false);
pref("browser.ml.chat.sidebar", false);
pref("browser.ml.linkPreview.enabled", false);
pref("browser.tabs.groups.smart.enabled", false);
pref("browser.aiwindow.enabled", false);
pref("browser.translations.enable", false);
pref("dom.webnn.enabled", false);
pref("browser.launcherProcess.enabled", false);

// === 2. Zero Telemetry, Studies, Pocket, Terms-of-Use & First-Run Bloat ===
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.archive.enabled", false);
pref("toolkit.telemetry.server", "");
pref("toolkit.telemetry.newProfilePing.enabled", false);
pref("toolkit.telemetry.shutdownPingSender.enabled", false);
pref("toolkit.telemetry.updatePing.enabled", false);
pref("toolkit.telemetry.bhrPing.enabled", false);
pref("toolkit.telemetry.firstShutdownPing.enabled", false);
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
pref("datareporting.policy.dataSubmissionPolicyAcceptedVersion", 999);
pref("datareporting.policy.dataSubmissionPolicyNotifiedTime", "1765972800000");
pref("datareporting.policy.firstRunURL", "");
pref("termsofuse.bypassNotification", true);
pref("termsofuse.acceptedVersion", 999);
pref("termsofuse.acceptedDate", "1765972800000");
pref("termsofuse.firstAcceptedDate", "1765972800000");
pref("browser.preonboarding.enabled", false);
pref("browser.preonboarding.requireAction", false);
pref("browser.preonboarding.screens", "[]");
pref("browser.aboutwelcome.enabled", false);
pref("browser.aboutwelcome.experimentsGate.enabled", false);
pref("trailhead.firstrun.didSeeAboutWelcome", true);
pref("trailhead.firstrun.didHandleCampaignAction", true);
pref("startup.homepage_welcome_url", "");
pref("startup.homepage_welcome_url.additional", "");
pref("startup.homepage_override_url", "");
pref("browser.startup.homepage_override.mstone", "ignore");
pref("browser.startup.firstrunSkipsHomepage", false);
pref("browser.laterrun.enabled", false);
pref("browser.shell.checkDefaultBrowser", false);
pref("browser.privacySegmentation.createdShortcut", true);
pref("sidebar.verticalTabs.dragToPinPromo.dismissed", true);
pref("browser.startup.windowsLaunchOnLogin.enabled", false);
pref("messaging-system.rsexperimentloader.enabled", false);
pref("browser.preferences.moreFromMozilla", false);
pref("browser.vpn_promo.enabled", false);
pref("browser.ipProtection.enabled", false);
pref("identity.fxaccounts.enabled", false);
pref("app.normandy.enabled", false);
pref("app.normandy.api_url", "");
pref("app.shield.optoutstudies.enabled", false);
pref("browser.discovery.enabled", false);
pref("extensions.htmlaboutaddons.recommendations.enabled", false);
pref("browser.ping-centre.telemetry", false);
pref("extensions.pocket.enabled", false);
pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
pref("browser.newtabpage.activity-stream.telemetry", false);
pref("browser.newtabpage.activity-stream.feeds.topsites", false);
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
pref("breakpad.reportURL", "");

// === 3. Zero Mozilla Updater + Homura GitHub Security Push Updater ===
pref("app.update.auto", false);
pref("app.update.background.enabled", false);
pref("app.update.BITS.enabled", false);
pref("homura.updater.mode", "security_auto"); // "security_auto" | "manual" | "offline"

// === 4. Zero History (Bookmarks-Only Navigation) ===
pref("places.history.enabled", false);
pref("browser.formfill.enable", false);
pref("browser.urlbar.suggest.history", false);
pref("browser.urlbar.suggest.bookmark", true);
pref("browser.urlbar.suggest.openpage", true);
pref("browser.urlbar.suggest.engines", false);
pref("browser.urlbar.suggest.searches", false);
pref("browser.urlbar.suggest.topsites", false);
pref("browser.urlbar.quicksuggest.enabled", false);

// === 5. Thermal Memory Engine & High-Speed Responsiveness Tuning ===
pref("browser.sessionhistory.max_total_viewers", 1); // Instant Back/Forward for 1 recent page while Ash sleep drops idle RAM
pref("dom.ipc.processCount", 4); // Bounded process pool to curb per-tab OS overhead
pref("fission.autostart", false); // Pooled Low-RAM default; toggleable to Strict Fission
pref("dom.ipc.processPrelaunch.enabled", true);
pref("browser.newtab.preload", true);
pref("dom.min_background_timeout_value", 5000); // Throttle non-streaming background JS timers
pref("browser.tabs.unloadOnLowMemory", true);
pref("browser.sessionstore.interval", 30000); // Reduce disk write stutter while typing/scrolling
pref("network.http.http3.enable", true); // Fast QUIC transport
pref("network.http.max-persistent-connections-per-server", 8);
pref("network.http.speculative-parallel-limit", 0);
pref("network.dns.disablePrefetch", true);
pref("network.prefetch-next", false);
pref("network.predictor.enabled", false);
pref("homura.thermal.smolderMinutes", 2);
pref("homura.thermal.ashMinutes", 10);
pref("homura.thermal.streamingShield", true);
pref("homura.ramBadge.enabled", true);
pref("homura.ramBadge.refreshMs", 2500);
pref("homura.ramBadge.unitMode", "compact"); // "compact" | "explicit"
pref("homura.ramBadge.displayMode", "flame"); // "flame" | "flame-hover" | "hybrid" | "number"

// === 6. Video Streaming & Hardware WebRender Acceleration ===
pref("media.hardware-video-decoding.enabled", true);
pref("media.eme.enabled", true); // Toggleable DRM for Netflix/Twitch/Spotify streams
pref("media.videocontrols.picture-in-picture.enabled", true);
pref("gfx.webrender.all", true);
pref("gfx.webrender.precache-shaders", true);
pref("layers.gpu-process.enabled", true);
pref("general.smoothScroll.msdPhysics.enabled", true);
pref("widget.windows.mica", false);

// === 7. Streaming-Safe Privacy Fortress, Security Hardening & Native Popups ===
pref("browser.contentblocking.category", "strict");
pref("network.cookie.cookieBehavior", 5); // Total Cookie Protection (dFPI)
pref("dom.security.https_only_mode", true);
pref("dom.security.https_only_mode_send_http_background_request", false);
pref("network.http.referer.XOriginTrimmingPolicy", 2); // Origin-only referrer across third-party sites
pref("security.tls.version.min", 3); // Enforce TLS 1.2+ minimum
pref("security.OCSP.enabled", 1);
pref("extensions.postDownloadThirdPartyPrompt", true);
pref("media.peerconnection.ice.default_address_only", true);
pref("media.peerconnection.ice.no_host", true);
pref("privacy.resistFingerprinting", false); // Streaming-safe default; 1-click toggle in Settings
pref("privacy.sanitize.sanitizeOnShutdown", false); // 1-click Clear-on-Exit toggle in Settings
pref("dom.disable_open_during_load", true);
pref("dom.popup_allowed_events", "click dblclick");
pref("browser.download.always_ask_before_handling_new_types", true);
pref("browser.download.saveZoneInformation", true);
pref("network.trr.mode", 2); // DNS-over-HTTPS (Quad9 Malware Shield default)
pref("network.trr.uri", "https://dns.quad9.net/dns-query");
pref("privacy.userContext.enabled", true); // Container Tabs + Burner Tabs
pref("privacy.userContext.ui.enabled", true);

// === 8. Homura Anti-AI Shield & Native Dark Theme Defaults (Zero White Flash) ===
pref("ui.systemUsesDarkTheme", 1);
pref("extensions.activeThemeID", "firefox-compact-dark@mozilla.org");
pref("browser.theme.toolbar-theme", 0);
pref("browser.theme.content-theme", 0);
pref("layout.css.prefers-color-scheme.content-override", 0);
pref("browser.display.background_color", "#0E0918");
pref("browser.display.background_color.dark", "#0E0918");
pref("browser.startup.preXulSkeletonUI", false);
pref("browser.startup.blankWindow", false);
pref("browser.startup.homepage", "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml");
pref("homura.antiAi.enabled", true);
pref("homura.antiAi.googleGeminiStrip", true);
pref("homura.antiAi.googleClassicWebUdm14", false); // Optional pure ?udm=14 mode
pref("homura.antiAi.socialAndVideoStrip", true);
pref("homura.antiAi.blockWebNN", true);
pref("homura.privacy.stripTrackingParams", true);
pref("homura.privacy.blockGoogleOneTap", true);
pref("permissions.default.desktop-notification", 2);
pref("media.autoplay.default", 5);
pref("homura.darkMode.mode", "smart");
pref("homura.darkMode.warmthPct", 6);
pref("homura.darkMode.bypassHosts", "[]");
pref("pdfjs.viewerCssTheme", 2);
pref("homura.thermal.keepAwakeHosts", "");
pref("homura.theme.activePreset", "dark-flames-night");
pref("homura.ui.verticalTabs", false);
pref("homura.ui.toolbarButtons", "workspaces,ram,bookmarks,downloads,shield,timetravel");
pref("homura.welcome.completed", false);
pref("homura.startpage.city", "");
pref("homura.startpage.region", "");
pref("homura.startpage.country", "");
pref("homura.startpage.lat", "");
pref("homura.startpage.lon", "");
pref("homura.startpage.localFeedEnabled", true);
pref("homura.startpage.newsScope", "blend");
pref("homura.startpage.newsLayout", "magazine");
pref("homura.startpage.showThumbnails", true);
pref("homura.startpage.refreshPolicy", "auto");
pref("homura.startpage.activeTopic", "local");
pref("homura.startpage.customTopicKeyword", "");
pref("homura.startpage.openInBurner", false);
pref("homura.startpage.savedRegions", "[]");
pref("homura.startpage.customFeeds", "[]");
pref("homura.startpage.interests", "[]");
pref("homura.startpage.autoLoadMore", false);
pref("homura.startpage.mutedSources", "[]");
pref("homura.startpage.mutedKeywords", "[]");
pref("homura.startpage.tempUnit", "C");
pref("homura.startpage.backdrop", "starry-ember");
pref("homura.search.default", "Startpage");
pref("homura.arcade.bestScore", 0);
pref("homura.arcade.sfxEnabled", true);

// === 5. Homura Time Travel (Wayback Archive Routing & URL Masking) ===
pref("homura.timeTravel.enabled", false);
pref("homura.timeTravel.targetDate", "2012-06-15");
pref("homura.timeTravel.targetTime", "12:00");
pref("homura.timeTravel.hideArchiveUrl", true);
pref("homura.timeTravel.stripBanner", true);
pref("homura.timeTravel.bypassSearches", true);

// === 6. Workspaces, Session Continuity & Downloads ===
pref("homura.workspaces.active", "general");
pref("homura.session.restoreNonBurner", false);
pref("homura.downloads.clearOnExit", true);
pref("homura.audio.defaultBoostPct", 100);
pref("homura.videoGrabber.enabled", true);
pref("homura.videoGrabber.quality", "best");

// === 7. Strict Firefox Profile & Extension Scope Isolation ===
// Restrict extension/theme discovery to Homura's profile (1) and app dir (4),
// preventing scans of Firefox's shared %APPDATA%\Mozilla\Extensions or system/registry scopes (2, 8).
pref("extensions.enabledScopes", 5);
pref("extensions.sideloadScopes", 5);
pref("extensions.autoDisableScopes", 0);
pref("extensions.getAddons.cache.enabled", false);
pref("extensions.getAddons.discovery.api_url", "");
pref("homura.thermal.ramCeilingMb", 2048);
pref("homura.ui.atmosphericMenus", true);
pref("widget.windows.mica.popups", 0);
pref("view_source.tab", false);
pref("browser.menu.showViewImageInfo", true);
pref("homura.ui.splitStopReload", true);
pref("homura.ui.statusBar.enabled", true);
pref("homura.ui.scalePct", 100);
pref("homura.ui.highContrastFocus", false);
pref("homura.ui.reduceMotion", false);
pref("homura.profiles.showPickerOnStartup", false);
pref("homura.updater.lastSeenVersion", "");
