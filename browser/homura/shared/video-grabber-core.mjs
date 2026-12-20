/**
 * Pure core logic & strict domain allowlist for Homura's right-click
 * Video Grabber. Strictly restricts downloads to YouTube and allowlisted
 * social media platforms — blocking movie, TV, DRM streaming, and arbitrary sites.
 */

const BLOCKED_ENTERTAINMENT_HOSTS = [
  "netflix.com",
  "disneyplus.com",
  "hulu.com",
  "max.com",
  "hbomax.com",
  "primevideo.com",
  "amazon.com",
  "amazon.co.uk",
  "amazon.ca",
  "amazon.de",
  "tv.apple.com",
  "peacocktv.com",
  "paramountplus.com",
  "crunchyroll.com",
  "funimation.com",
  "hidive.com",
  "tubitv.com",
  "pluto.tv",
  "plex.tv",
  "crave.ca",
  "nowtv.com",
  "stan.com.au",
  "hotstar.com",
  "jiocinema.com",
  "sonyliv.com",
  "zee5.com",
  "rakuten.tv",
  "vudu.com",
  "fandango.com",
  "fmovies",
  "123movies",
  "soap2day",
  "putlocker",
  "flixhq",
  "hdtoday",
  "hurawatch",
  "solarmovie",
  "watchseries",
  "kimcartoon",
  "aniwave",
  "gogoanime",
  "9anime",
  "hianime",
];

export const ALLOWED_SOCIAL_PLATFORMS = [
  {
    id: "youtube",
    label: "YouTube",
    hosts: ["youtube.com", "youtube-nocookie.com", "youtu.be"],
    isVideoPath(urlObj) {
      const host = urlObj.hostname.toLowerCase();
      if (host === "youtu.be" || host.endsWith(".youtu.be")) {
        return urlObj.pathname.length > 1;
      }
      return /^\/(watch(?:$|[/?])|shorts\/|live\/|embed\/|clip\/)/i.test(urlObj.pathname) || urlObj.searchParams.has("v");
    },
  },
  {
    id: "instagram",
    label: "Instagram",
    hosts: ["instagram.com"],
    isVideoPath(urlObj) {
      return /^\/(reel|reels|p|tv|stories)\//i.test(urlObj.pathname);
    },
  },
  {
    id: "facebook",
    label: "Facebook",
    hosts: ["facebook.com", "fb.watch"],
    isVideoPath(urlObj) {
      const host = urlObj.hostname.toLowerCase();
      if (host === "fb.watch" || host.endsWith(".fb.watch")) {
        return urlObj.pathname.length > 1;
      }
      return (
        /^\/(watch(?:\/|$)|reel\/|videos\/|video\.php|share\/[vr]\/)/i.test(urlObj.pathname) ||
        /^\/[^/]+\/videos\//i.test(urlObj.pathname) ||
        urlObj.searchParams.has("v")
      );
    },
  },
  {
    id: "tiktok",
    label: "TikTok",
    hosts: ["tiktok.com"],
    isVideoPath(urlObj) {
      const host = urlObj.hostname.toLowerCase();
      if (host.startsWith("vt.") || host.startsWith("vm.")) {
        return urlObj.pathname.length > 1;
      }
      return /^\/(@[^/]+\/video\/|video\/|t\/)/i.test(urlObj.pathname);
    },
  },
  {
    id: "x",
    label: "X (Twitter)",
    hosts: ["x.com", "twitter.com"],
    isVideoPath(urlObj) {
      return /^\/[^/]+\/status\/\d+/i.test(urlObj.pathname) || /^\/i\/status\/\d+/i.test(urlObj.pathname);
    },
  },
  {
    id: "reddit",
    label: "Reddit",
    hosts: ["reddit.com", "v.redd.it"],
    isVideoPath(urlObj) {
      const host = urlObj.hostname.toLowerCase();
      if (host === "v.redd.it") return urlObj.pathname.length > 1;
      return /^\/r\/[^/]+\/comments\//i.test(urlObj.pathname) || /^\/video\//i.test(urlObj.pathname);
    },
  },
  {
    id: "threads",
    label: "Threads",
    hosts: ["threads.net"],
    isVideoPath(urlObj) {
      return /\/post\//i.test(urlObj.pathname) || /^\/t\//i.test(urlObj.pathname);
    },
  },
  {
    id: "bluesky",
    label: "Bluesky",
    hosts: ["bsky.app"],
    isVideoPath(urlObj) {
      return /^\/profile\/[^/]+\/post\//i.test(urlObj.pathname);
    },
  },
];

const DIRECT_SOCIAL_CDN_HOSTS = [
  "fbcdn.net",
  "cdninstagram.com",
  "twimg.com",
  "tiktokcdn.com",
  "v.redd.it",
];

function hostMatches(hostname, baseHost) {
  return hostname === baseHost || hostname.endsWith("." + baseHost);
}

function isExplicitlyBlockedEntertainment(hostname) {
  return BLOCKED_ENTERTAINMENT_HOSTS.some((blocked) =>
    blocked.includes(".") ? hostMatches(hostname, blocked) : hostname.includes(blocked)
  );
}

export function cleanSocialVideoUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return "";
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return "";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "";

  const stripParams = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
    "igshid",
    "si",
    "pp",
    "feature",
    "s",
    "t",
  ];
  // Preserve timestamp `t` on YouTube watch URLs, strip elsewhere cleanly
  const host = u.hostname.toLowerCase();
  const isYt = hostMatches(host, "youtube.com") || hostMatches(host, "youtu.be");
  for (const key of stripParams) {
    if (key === "t" && isYt) continue;
    if (key === "s" && !hostMatches(host, "x.com") && !hostMatches(host, "twitter.com")) continue;
    u.searchParams.delete(key);
  }
  return u.toString();
}

export function isAllowedSocialVideoUrl(rawUrl, options = {}) {
  const clean = cleanSocialVideoUrl(rawUrl);
  if (!clean) {
    return {
      allowed: false,
      platform: null,
      label: "",
      cleanUrl: "",
      reason: "URL must be a valid HTTP(S) link without control characters.",
    };
  }

  const u = new URL(clean);
  const host = u.hostname.toLowerCase();
  if (isExplicitlyBlockedEntertainment(host)) {
    return {
      allowed: false,
      platform: null,
      label: "",
      cleanUrl: "",
      reason: "Movie, TV, and commercial streaming websites are blocked.",
    };
  }

  for (const spec of ALLOWED_SOCIAL_PLATFORMS) {
    if (spec.hosts.some((h) => hostMatches(host, h))) {
      if (options.allowPlatformRootWhenOnVideo || spec.isVideoPath(u)) {
        return {
          allowed: true,
          platform: spec.id,
          label: spec.label,
          cleanUrl: clean,
          directStream: false,
          reason: "",
        };
      }
      return {
        allowed: false,
        platform: spec.id,
        label: spec.label,
        cleanUrl: "",
        reason: `Open or right-click a specific ${spec.label} video link, post, reel, or watch page.`,
      };
    }
  }

  if (options.parentPagePlatform && DIRECT_SOCIAL_CDN_HOSTS.some((cdn) => hostMatches(host, cdn))) {
    if (/\.(mp4|m4v|webm)(?:$|\?)/i.test(u.pathname + u.search)) {
      return {
        allowed: true,
        platform: options.parentPagePlatform,
        label: options.parentPageLabel || "Social Video",
        cleanUrl: clean,
        directStream: true,
        reason: "",
      };
    }
  }

  return {
    allowed: false,
    platform: null,
    label: "",
    cleanUrl: "",
    reason: "Only YouTube and allowlisted social platforms are supported (no movie/TV sites).",
  };
}

/**
 * Determine if the current right-click context should display "Download Best Quality Video (MP4)"
 * and resolve the canonical YouTube / social video target URL.
 */
export function resolveSocialVideoTarget({ pageUrl = "", linkUrl = "", mediaUrl = "", onVideo = false } = {}) {
  // 1. Prefer explicit link right-clicked by user (e.g. YouTube thumbnail, IG Reel link, FB post link)
  if (linkUrl) {
    const linkRes = isAllowedSocialVideoUrl(linkUrl);
    if (linkRes.allowed) return linkRes;
  }

  // 2. Check page platform context first (for feed scrolling & non-blob direct social CDN video streams)
  let pageSpec = null;
  const cleanPage = cleanSocialVideoUrl(pageUrl);
  if (cleanPage) {
    const pageHost = new URL(cleanPage).hostname.toLowerCase();
    if (!isExplicitlyBlockedEntertainment(pageHost)) {
      pageSpec = ALLOWED_SOCIAL_PLATFORMS.find((s) => s.hosts.some((h) => hostMatches(pageHost, h))) || null;
    }
  }

  // 3. If right-clicking a direct CDN <video src="https://...mp4"> hosted inside an allowlisted social page
  if (pageSpec && mediaUrl && !/^blob:/i.test(mediaUrl)) {
    const mediaRes = isAllowedSocialVideoUrl(mediaUrl, {
      parentPagePlatform: pageSpec.id,
      parentPageLabel: pageSpec.label,
    });
    if (mediaRes.allowed) return mediaRes;
  }

  // 4. Otherwise allow pageUrl if it's an allowlisted watch/reel/video/status page
  // (or an active <video> inside a social feed like Instagram/Facebook home when right-clicked cleanly)
  if (pageUrl) {
    const pageRes = isAllowedSocialVideoUrl(pageUrl, {
      allowPlatformRootWhenOnVideo: false,
    });
    if (pageRes.allowed) return pageRes;
  }

  // Note: If on a generic social homepage right-clicking a non-video image/link without linkUrl, deny cleanly
  if (onVideo && pageSpec && linkUrl) {
    const fallbackLink = isAllowedSocialVideoUrl(linkUrl);
    if (fallbackLink.allowed) return fallbackLink;
  }

  return {
    allowed: false,
    platform: null,
    label: "",
    cleanUrl: "",
    reason: "Right-click a video or post link on YouTube, Instagram, Facebook, TikTok, X, or Reddit.",
  };
}

export function buildYtDlpCommandArgs({
  url,
  outputDir,
  ffmpegDir = "",
  hasFfmpeg = true,
  quality = "best",
} = {}) {
  const verdict = isAllowedSocialVideoUrl(url);
  if (!verdict.allowed) {
    throw new Error(verdict.reason || "Blocked URL");
  }
  if (!outputDir || /[\r\n\0]/.test(outputDir) || outputDir.startsWith("-")) {
    throw new Error("Invalid output directory");
  }
  if (verdict.cleanUrl.startsWith("-")) {
    throw new Error("Refused unsafe URL");
  }

  const args = ["--no-config", "--no-playlist", "--restrict-filenames", "--newline"];

  if (quality === "audio_mp3" && hasFfmpeg) {
    args.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
  } else if (quality === "1080p" && hasFfmpeg) {
    args.push(
      "-f",
      "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080][ext=mp4]/b",
      "--merge-output-format",
      "mp4"
    );
  } else if (hasFfmpeg) {
    args.push(
      "-f",
      "bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b[ext=mp4]/b",
      "--merge-output-format",
      "mp4"
    );
  } else {
    args.push("-f", "b[ext=mp4]/b");
  }

  if (hasFfmpeg && ffmpegDir && !/[\r\n\0]/.test(ffmpegDir)) {
    args.push("--ffmpeg-location", ffmpegDir);
  }

  args.push("-P", outputDir, "-o", "%(title).100B [%(id)s].%(ext)s", "--", verdict.cleanUrl);
  return args;
}

export function deriveDisplayFilenameFromPath(filePath, targetExt = "") {
  if (typeof filePath !== "string" || !filePath.trim()) return "";
  const parts = filePath.trim().split(/[\\/]/);
  const base = parts[parts.length - 1] || "";
  if (!base) return "";
  const cleanExt = typeof targetExt === "string" ? targetExt.replace(/^\./, "").trim() : "";
  return base.replace(/\.f\d+(\.[a-z0-9]{2,5})$/i, cleanExt ? `.${cleanExt}` : "$1");
}

export function parseYtDlpOutputLine(rawLine) {
  if (typeof rawLine !== "string") return null;
  const line = rawLine.replace(/\x1b\[[0-9;]*m/g, "").trim();
  if (!line) return null;

  const mergerMatch = line.match(/^\[Merger\]\s+Merging formats into\s+"(.+)"$/i);
  if (mergerMatch) {
    return {
      kind: "destination",
      path: mergerMatch[1].trim(),
      isFinal: true,
      phase: "Muxing MP4...",
    };
  }

  const extractMatch = line.match(/^\[ExtractAudio\]\s+Destination:\s+(.+)$/i);
  if (extractMatch) {
    return {
      kind: "destination",
      path: extractMatch[1].trim(),
      isFinal: true,
      phase: "Converting to MP3...",
    };
  }

  const convertMatch = line.match(
    /^\[(?:VideoRemuxer|VideoConvertor|Fixup[^\]]+)\]\s+(?:Converting[^;]*;\s*)?Destination:\s+(.+)$/i
  );
  if (convertMatch) {
    return {
      kind: "destination",
      path: convertMatch[1].trim(),
      isFinal: true,
      phase: "Finalizing format...",
    };
  }

  const alreadyMatch = line.match(/^\[download\]\s+(.+?)\s+has already been downloaded\s*$/i);
  if (alreadyMatch) {
    return {
      kind: "already",
      path: alreadyMatch[1].trim(),
      percent: 100,
    };
  }

  const destMatch = line.match(/^\[download\]\s+Destination:\s+(.+)$/i);
  if (destMatch) {
    return {
      kind: "destination",
      path: destMatch[1].trim(),
      isFinal: false,
    };
  }

  const pctMatch = line.match(
    /^\[download\]\s+(\d+(?:\.\d+)?)%(?:\s+of\s+~?\s*([^\s]+))?(?:.*?\sat\s+([^\s]+))?(?:.*?\sETA\s+([^\s]+))?/i
  );
  if (pctMatch) {
    const pct = Math.min(100, Math.max(0, Number(pctMatch[1])));
    return {
      kind: "progress",
      percent: Number.isFinite(pct) ? pct : 0,
      totalStr: pctMatch[2] || "",
      speedStr: pctMatch[3] && pctMatch[3] !== "Unknown" ? pctMatch[3] : "",
      etaStr: pctMatch[4] && pctMatch[4] !== "Unknown" ? pctMatch[4] : "",
    };
  }

  return null;
}
