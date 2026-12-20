/**
 * NetErrorGameParent.sys.mjs — Persists offline Ember Flight high scores and
 * sound preference cleanly in Services.prefs (zero browsing history stored).
 */

export class NetErrorGameParent extends JSWindowActorParent {
  receiveMessage(message) {
    switch (message.name) {
      case "HomuraArcade:GetState":
        return {
          bestScore: Services.prefs.getIntPref("homura.arcade.bestScore", 0),
          sfxEnabled: Services.prefs.getBoolPref("homura.arcade.sfxEnabled", true),
        };

      case "HomuraArcade:SaveBestScore": {
        const next = Math.max(0, Number(message.data?.bestScore) || 0);
        const cur = Services.prefs.getIntPref("homura.arcade.bestScore", 0);
        if (next > cur) Services.prefs.setIntPref("homura.arcade.bestScore", next);
        return true;
      }

      case "HomuraArcade:SetSfxEnabled":
        Services.prefs.setBoolPref("homura.arcade.sfxEnabled", Boolean(message.data?.sfxEnabled));
        return true;

      default:
        return null;
    }
  }
}
