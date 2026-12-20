/**
 * Curated directory of built-in Gecko diagnostic and power-user `about:*` pages
 * exposed inside Homura's Internals tab and Command Palette.
 */

export const ENGINE_INTERNALS_GROUPS = Object.freeze([
  {
    group: "Preferences & Configuration",
    items: [
      { url: "about:config", title: "Preference Editor", desc: "Inspect or toggle raw engine flags and advanced runtime switches." },
      { url: "about:logins", title: "Local Password Vault", desc: "Manage, copy, or remove locally encrypted saved site logins." },
      { url: "about:policies", title: "Active Policies", desc: "Verify Homura's active zero-AI, zero-telemetry, and uBlock policies." },
      { url: "about:support", title: "Hardware & Codec Support", desc: "Check GPU rendering, Direct3D11 compositing, and AV1/VP9 decoding." },
    ],
  },
  {
    group: "Memory, Tabs & Performance",
    items: [
      { url: "about:processes", title: "Process & CPU Manager", desc: "Live breakdown of memory and CPU threads per process and site." },
      { url: "about:memory", title: "Heap & Memory Reports", desc: "Deep heap measurement with on-demand GC/CC and allocator minimize actions." },
      { url: "about:unloads", title: "Tab Unload Priority", desc: "Inspect background tab hibernation order and memory weights." },
      { url: "about:performance", title: "Task Manager", desc: "Track page energy impact and runaway JavaScript tasks." },
    ],
  },
  {
    group: "Network, Security & Storage",
    items: [
      { url: "about:networking", title: "Network & DNS Inspector", desc: "Inspect live HTTP/3 sockets, DNS-over-HTTPS cache, and lookups." },
      { url: "about:webrtc", title: "WebRTC Diagnostics", desc: "Confirm ICE host IP leak suppression and peer connection state." },
      { url: "about:serviceworkers", title: "Service Workers", desc: "View or unregister persistent background workers left by websites." },
      { url: "about:cache", title: "Cache Storage", desc: "Check in-memory and disk cache occupancy and entries." },
      { url: "about:url-classifier", title: "Badware & Tracker Lists", desc: "Inspect active phishing/malware protection database status." },
    ],
  },
  {
    group: "Extensions & Full Index",
    items: [
      { url: "about:welcome", title: "Thanks & Welcome Showcase", desc: "Overview of Homura's portable architecture, RAM tools & shortcuts." },
      { url: "about:legal", title: "Privacy Policy, Terms & Licenses", desc: "Global privacy disclosure, endpoint inventory, MPL-2.0 & GPLv3 notices." },
      { url: "about:addons", title: "Extensions & uBlock Origin", desc: "Configure uBlock Origin filter lists or manage installed extensions." },
      { url: "about:ember", title: "Ember Flight Arcade", desc: "Play Homura's offline 16-bit pixel Firebird mini-game anytime." },
      { url: "about:about", title: "All Built-in Routes", desc: "Complete raw index of every registered internal diagnostic URL." },
    ],
  },
]);
