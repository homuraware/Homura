/**
 * BurnerTabs.sys.mjs — Ephemeral Container Tabs ("Burner Tabs") that isolate
 * sketchy or untrusted websites and incinerate all cookies, cache, and site
 * storage immediately when closed.
 */

const BURNER_ICON = "chill"; // Firefox ContextualIdentityService icon slot styled with flame CSS
const BURNER_COLOR = "orange";

export const BurnerTabs = {
  _ephemeralIds: new Set(),

  init(chromeWindow) {
    const gBrowser = chromeWindow?.gBrowser;
    if (!gBrowser) return;

    gBrowser.tabContainer.addEventListener("TabClose", (event) => {
      const tab = event.target;
      const contextId = Number(tab.getAttribute("usercontextid") || 0);
      if (contextId && this._ephemeralIds.has(contextId)) {
        this._incinerateContext(contextId);
      }
    });
  },

  openBurnerTab(chromeWindow, url = "about:newtab") {
    const cis = ChromeUtils.importESModule(
      "resource://gre/modules/ContextualIdentityService.sys.mjs"
    ).ContextualIdentityService;
    cis.ensureDataReady();

    const identity = cis.create(
      `Burner-${Date.now().toString(36)}`,
      BURNER_ICON,
      BURNER_COLOR
    );
    this._ephemeralIds.add(identity.userContextId);

    const tab = chromeWindow.gBrowser.addTrustedTab(url, {
      userContextId: identity.userContextId,
      inBackground: false,
      skipAnimation: false,
    });
    tab.setAttribute("homura-burner", "true");
    if (tab.linkedBrowser) {
      tab.linkedBrowser.setAttribute("disablehistory", "true");
    }
    return tab;
  },

  _incinerateContext(userContextId) {
    this._ephemeralIds.delete(userContextId);
    Services.clearData.deleteDataFromOriginAttributesPattern(
      { userContextId },
      () => {
        const cis = ChromeUtils.importESModule(
          "resource://gre/modules/ContextualIdentityService.sys.mjs"
        ).ContextualIdentityService;
        cis.remove(userContextId);
      }
    );
  },
};
