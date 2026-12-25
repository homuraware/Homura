/**
 * PageInfoEnhancer.sys.mjs — Enhances Page Info -> Media & View Image Info
 * with HTTP caching headers (Cache-Control, Expires, ETag, Last-Modified)
 * and a 1-click "Save All Media..." action for bulk-saving images & videos.
 */

const HTML_NS = "http://www.w3.org/1999/xhtml";

export function parseCacheHeadersText(responseHead) {
  const raw = String(responseHead || "");
  if (!raw) return "";
  const interesting = [];
  const wanted = ["cache-control", "expires", "etag", "last-modified", "age"];
  for (const key of wanted) {
    const match = raw.match(new RegExp(`^${key}:\\s*(.+)$`, "im"));
    if (match?.[1]) {
      const label = key
        .split("-")
        .map((p) => (p.toLowerCase() === "etag" ? "ETag" : p.charAt(0).toUpperCase() + p.slice(1)))
        .join("-");
      interesting.push(`${label}: ${match[1].trim()}`);
    }
  }
  return interesting.join("  |  ");
}

function queryDiskCacheHeaders(url, isPrivate, callback) {
  const cleanUrl = String(url || "").replace(/#.*$/, "");
  if (!cleanUrl || !/^https?:/i.test(cleanUrl)) {
    callback("Not HTTP(S) cached (inline / local resource)");
    return;
  }
  try {
    const lci = isPrivate
      ? Services.loadContextInfo.private
      : Services.loadContextInfo.default;
    const cacheService = Cc["@mozilla.org/netwerk/cache-storage-service;1"].getService(
      Ci.nsICacheStorageService
    );
    const storage = cacheService.diskCacheStorage(lci);
    storage.asyncOpenURI(
      Services.io.newURI(cleanUrl),
      "",
      Ci.nsICacheStorage.OPEN_READONLY,
      {
        onCacheEntryCheck() {
          return Ci.nsICacheEntryOpenCallback.ENTRY_WANTED;
        },
        onCacheEntryAvailable(entry) {
          if (!entry) {
            callback("Not in disk cache");
            return;
          }
          try {
            const head = entry.getMetaDataElement("response-head");
            const summary = parseCacheHeadersText(head);
            if (summary) {
              callback(summary);
              return;
            }
            const exp = Number(entry.expirationTime || 0);
            if (exp > 0 && exp < 0xffffffff) {
              callback(`Expires: ${new Date(exp * 1000).toUTCString()}`);
              return;
            }
            callback("Cached (no explicit Cache-Control / ETag headers)");
          } catch {
            callback("Cached (metadata unavailable)");
          }
        },
      }
    );
  } catch {
    callback("Cache unavailable");
  }
}

export function initPageInfoEnhancements(win) {
  const doc = win?.document;
  if (!doc || win.__homuraPageInfoEnhanced) return;
  win.__homuraPageInfoEnhanced = true;

  const mediaTable = doc.getElementById("mediaTable");
  if (!mediaTable) return;

  let cacheInput = doc.getElementById("homuraImageCacheText");
  if (!doc.getElementById("homuraMediaCacheRow")) {
    const row = doc.createElementNS(HTML_NS, "tr");
    row.id = "homuraMediaCacheRow";

    const th = doc.createElementNS(HTML_NS, "th");
    const lbl = doc.createXULElement("label");
    lbl.setAttribute("control", "homuraImageCacheText");
    lbl.textContent = "Caching:";
    th.appendChild(lbl);

    const td = doc.createElementNS(HTML_NS, "td");
    cacheInput = doc.createElementNS(HTML_NS, "input");
    cacheInput.id = "homuraImageCacheText";
    cacheInput.readOnly = true;
    td.appendChild(cacheInput);

    row.append(th, td);
    const sizeRow = doc.getElementById("mediaSizeRow");
    if (sizeRow?.nextSibling) {
      mediaTable.insertBefore(row, sizeRow.nextSibling);
    } else {
      mediaTable.appendChild(row);
    }
  }

  const imageSaveBox = doc.getElementById("imageSaveBox");
  if (imageSaveBox && !doc.getElementById("homuraBulkSaveImagesBtn")) {
    const bulkBtn = doc.createXULElement("button");
    bulkBtn.id = "homuraBulkSaveImagesBtn";
    bulkBtn.setAttribute("label", "Save All Media…");
    bulkBtn.addEventListener("command", () => {
      const tree = doc.getElementById("imagetree");
      if (!tree?.view?.selection) return;
      tree.view.selection.selectAll();
      if (typeof win.saveMedia === "function") {
        win.saveMedia();
      } else {
        doc.getElementById("imagesaveasbutton")?.click();
      }
    });
    const selectAllBtn = doc.getElementById("selectallbutton");
    if (selectAllBtn) {
      imageSaveBox.insertBefore(bulkBtn, selectAllBtn);
    } else {
      imageSaveBox.appendChild(bulkBtn);
    }
  }

  let lastCheckedUrl = "";
  const refreshSelectedMediaCache = () => {
    const urlInput = doc.getElementById("imageurltext");
    const url = String(urlInput?.value || "").trim();
    if (!cacheInput) return;
    if (!url) {
      cacheInput.value = "";
      lastCheckedUrl = "";
      return;
    }
    if (url === lastCheckedUrl && cacheInput.value) return;
    lastCheckedUrl = url;
    const isPrivate = Boolean(win.opener?.PrivateBrowsingUtils?.isWindowPrivate?.(win.opener));
    cacheInput.value = "Inspecting cache headers…";
    queryDiskCacheHeaders(url, isPrivate, (summary) => {
      if (!win.closed && doc.getElementById("imageurltext")?.value?.trim() === url) {
        cacheInput.value = summary;
      }
    });
  };

  const tree = doc.getElementById("imagetree");
  tree?.addEventListener("select", () => win.setTimeout(refreshSelectedMediaCache, 30));
  win.setTimeout(refreshSelectedMediaCache, 180);
}
