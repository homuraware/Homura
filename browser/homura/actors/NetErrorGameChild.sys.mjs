/**
 * NetErrorGameChild.sys.mjs — Spawns a periodic roving 16-bit pixel Firebird
 * easter egg across `about:neterror` viewports; clicking the bird mid-flight
 * launches "Ember Flight" in a clean full-viewport arcade overlay while keeping
 * TLS certificate warning pages untouched.
 */

import {
  createRovingPhoenixEasterEgg,
  mountEmberFlightWidget,
} from "resource://homura/shared/ember-flight.mjs";

const BLOCKED_CERT_ERRORS = /^(nssFailure|nssBadCert|certerror|sslv|mitm|blockedByPolicy|cspBlocked|xfoBlocked)/i;

export class NetErrorGameChild extends JSWindowActorChild {
  constructor() {
    super();
    this._widget = null;
    this._roving = null;
    this._overlay = null;
    this._arcadeState = { bestScore: 0, sfxEnabled: true };
  }

  handleEvent(event) {
    if (event.type === "DOMContentLoaded") {
      this._mountSecretBird();
    } else if (event.type === "pagehide" || event.type === "unload") {
      this._cleanup();
    }
  }

  _cleanup() {
    this._widget?.destroy();
    this._widget = null;
    this._roving?.destroy();
    this._roving = null;
    this._overlay?.remove();
    this._overlay = null;
  }

  _openFullscreenArcade(doc, win) {
    if (this._overlay) return;
    const overlay = doc.createElement("div");
    overlay.id = "homura-fullscreen-arcade";
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "99999",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "12px",
      padding: "24px",
      background:
        "radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--homura-flame-primary, #ea582a) 18%, rgba(18, 14, 28, 0.94)) 0%, color-mix(in srgb, var(--homura-bg-void, #0f0e13) 96%, transparent) 80%)",
      backdropFilter: "blur(10px)",
    });

    const onlineBar = doc.createElement("div");
    onlineBar.hidden = true;
    Object.assign(onlineBar.style, {
      padding: "8px 14px",
      borderRadius: "8px",
      background: "rgba(34, 197, 94, 0.16)",
      border: "1px solid rgba(34, 197, 94, 0.5)",
      color: "#86efac",
      fontSize: "13px",
      display: "none",
      alignItems: "center",
      gap: "12px",
    });
    const onlineTxt = doc.createElement("span");
    onlineTxt.textContent = "Connection appears back online.";
    const reloadBtn = doc.createElement("button");
    reloadBtn.type = "button";
    reloadBtn.textContent = "Reload Page";
    reloadBtn.addEventListener("click", () => {
      const card = doc.querySelector("net-error-card");
      const tryBtn =
        card?.shadowRoot?.querySelector("#errorTryAgain, moz-button[type='primary']") ||
        doc.getElementById("errorTryAgain");
      if (tryBtn?.click) tryBtn.click();
      else win.location.reload();
    });
    onlineBar.append(onlineTxt, reloadBtn);

    const gameSlot = doc.createElement("div");
    Object.assign(gameSlot.style, {
      width: "100%",
      display: "flex",
      justifyContent: "center",
    });

    const closeFullscreen = () => {
      this._widget?.destroy();
      this._widget = null;
      overlay.remove();
      this._overlay = null;
      this._roving?.resume();
    };

    overlay.append(onlineBar, gameSlot);
    doc.body.appendChild(overlay);
    this._overlay = overlay;

    win.addEventListener(
      "online",
      () => {
        if (this._overlay === overlay) {
          onlineBar.hidden = false;
          onlineBar.style.display = "flex";
        }
      },
      { once: true }
    );

    this._widget = mountEmberFlightWidget(gameSlot, {
      fullscreen: true,
      bestScore: this._arcadeState.bestScore,
      sfxEnabled: this._arcadeState.sfxEnabled,
      onBestScore: (bestScore) => {
        this._arcadeState.bestScore = Math.max(this._arcadeState.bestScore, bestScore);
        this.sendAsyncMessage("HomuraArcade:SaveBestScore", { bestScore });
      },
      onSfxToggle: (sfxEnabled) => {
        this._arcadeState.sfxEnabled = Boolean(sfxEnabled);
        this.sendAsyncMessage("HomuraArcade:SetSfxEnabled", { sfxEnabled });
      },
      onExit: closeFullscreen,
    });
    gameSlot.querySelector(".homura-arcade-shell")?.focus();
  }

  async _mountSecretBird() {
    const doc = this.document;
    const win = this.contentWindow;
    if (!doc || !win || win !== win.top) return;

    const uri = doc.documentURI || doc.location?.href || "";
    if (!uri.startsWith("about:neterror")) return;

    let errCode = "";
    try {
      const qIdx = uri.indexOf("?");
      if (qIdx !== -1) {
        errCode = new URLSearchParams(uri.slice(qIdx + 1)).get("e") || "";
      }
    } catch {
      // ignore query parsing errors
    }
    if (errCode && BLOCKED_CERT_ERRORS.test(errCode)) return;
    if (!doc.body || doc.getElementById("homura-roving-bird-btn")) return;

    this._roving = createRovingPhoenixEasterEgg(doc, () => {
      this._openFullscreenArcade(doc, win);
    });
    doc.body.appendChild(this._roving.element);

    win.addEventListener("pagehide", () => this._cleanup(), { once: true });

    try {
      const state = await this.sendQuery("HomuraArcade:GetState");
      if (state) this._arcadeState = state;
    } catch {
      // Fallback to default local state
    }
  }
}
