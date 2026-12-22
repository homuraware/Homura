/**
 * Pure Start Page helpers: zero-network timezone region inference, WMO weather
 * labels/icons, privacy-clean RSS redirect unwrapping, and sponsored filtering.
 */

const TIMEZONE_LOCATIONS = {
  "America/St_Johns": { city: "St. John's", region: "Newfoundland & Labrador", country: "CA", lat: 47.5615, lon: -52.7126 },
  "America/Halifax": { city: "Halifax", region: "Nova Scotia", country: "CA", lat: 44.6488, lon: -63.5752 },
  "America/Toronto": { city: "Toronto", region: "Ontario", country: "CA", lat: 43.6532, lon: -79.3832 },
  "America/Winnipeg": { city: "Winnipeg", region: "Manitoba", country: "CA", lat: 49.8951, lon: -97.1384 },
  "America/Edmonton": { city: "Edmonton", region: "Alberta", country: "CA", lat: 53.5461, lon: -113.4938 },
  "America/Vancouver": { city: "Vancouver", region: "British Columbia", country: "CA", lat: 49.2827, lon: -123.1207 },
  "America/New_York": { city: "New York", region: "New York", country: "US", lat: 40.7128, lon: -74.006 },
  "America/Chicago": { city: "Chicago", region: "Illinois", country: "US", lat: 41.8781, lon: -87.6298 },
  "America/Denver": { city: "Denver", region: "Colorado", country: "US", lat: 39.7392, lon: -104.9903 },
  "America/Los_Angeles": { city: "Los Angeles", region: "California", country: "US", lat: 34.0522, lon: -118.2437 },
  "America/Phoenix": { city: "Phoenix", region: "Arizona", country: "US", lat: 33.4484, lon: -112.074 },
  "America/Anchorage": { city: "Anchorage", region: "Alaska", country: "US", lat: 61.2181, lon: -149.9003 },
  "Pacific/Honolulu": { city: "Honolulu", region: "Hawaii", country: "US", lat: 21.3069, lon: -157.8583 },
  "Europe/London": { city: "London", region: "England", country: "GB", lat: 51.5072, lon: -0.1276 },
  "Europe/Dublin": { city: "Dublin", region: "Ireland", country: "IE", lat: 53.3498, lon: -6.2603 },
  "Europe/Paris": { city: "Paris", region: "France", country: "FR", lat: 48.8566, lon: 2.3522 },
  "Europe/Berlin": { city: "Berlin", region: "Germany", country: "DE", lat: 52.52, lon: 13.405 },
  "Europe/Amsterdam": { city: "Amsterdam", region: "Netherlands", country: "NL", lat: 52.3676, lon: 4.9041 },
  "Europe/Madrid": { city: "Madrid", region: "Spain", country: "ES", lat: 40.4168, lon: -3.7038 },
  "Europe/Rome": { city: "Rome", region: "Italy", country: "IT", lat: 41.9028, lon: 12.4964 },
  "Europe/Stockholm": { city: "Stockholm", region: "Sweden", country: "SE", lat: 59.3293, lon: 18.0686 },
  "Asia/Tokyo": { city: "Tokyo", region: "Japan", country: "JP", lat: 35.6762, lon: 139.6503 },
  "Asia/Seoul": { city: "Seoul", region: "South Korea", country: "KR", lat: 37.5665, lon: 126.978 },
  "Asia/Singapore": { city: "Singapore", region: "Singapore", country: "SG", lat: 1.3521, lon: 103.8198 },
  "Australia/Sydney": { city: "Sydney", region: "New South Wales", country: "AU", lat: -33.8688, lon: 151.2093 },
  "Australia/Melbourne": { city: "Melbourne", region: "Victoria", country: "AU", lat: -37.8136, lon: 144.9631 },
  "Pacific/Auckland": { city: "Auckland", region: "New Zealand", country: "NZ", lat: -36.8509, lon: 174.7645 },
};

/**
 * Derive a city & approximate coordinates strictly from the OS timezone string
 * (zero network requests or tracking).
 */
export function inferCityFromTimezone(tzName) {
  if (tzName && TIMEZONE_LOCATIONS[tzName]) {
    return { ...TIMEZONE_LOCATIONS[tzName], source: "timezone" };
  }
  const tail = String(tzName || "").split("/").pop()?.replace(/_/g, " ").trim();
  if (tail && tail !== "UTC") {
    return { city: tail, region: "", country: "", lat: null, lon: null, source: "timezone" };
  }
  return { city: "St. John's", region: "Newfoundland & Labrador", country: "CA", lat: 47.5615, lon: -52.7126, source: "default" };
}

export const COUNTRY_NAMES = Object.freeze({
  CA: "Canada",
  US: "United States",
  GB: "United Kingdom",
  IE: "Ireland",
  FR: "France",
  DE: "Germany",
  NL: "Netherlands",
  ES: "Spain",
  IT: "Italy",
  SE: "Sweden",
  JP: "Japan",
  KR: "South Korea",
  SG: "Singapore",
  AU: "Australia",
  NZ: "New Zealand",
});

export function normalizeCountryName(country) {
  const clean = String(country || "").trim();
  if (!clean) return "";
  return COUNTRY_NAMES[clean.toUpperCase()] || clean;
}

export const SEARCH_PROVIDERS = Object.freeze([
  {
    id: "Startpage",
    label: "Startpage",
    badge: "Recommended",
    tier: "private",
    tagline: "Private proxied Google results without IP logging or profiling.",
    searchUrl: "https://www.startpage.com/do/search?query=",
    urlTemplate: "https://www.startpage.com/do/search?query={searchTerms}",
  },
  {
    id: "DuckDuckGo",
    label: "DuckDuckGo",
    badge: "Private",
    tier: "private",
    tagline: "Zero search history, encrypted queries, and minimal tracker exposure.",
    searchUrl: "https://duckduckgo.com/?q=",
    urlTemplate: "https://duckduckgo.com/?q={searchTerms}",
  },
  {
    id: "Brave Search",
    label: "Brave Search",
    badge: "Private",
    tier: "private",
    tagline: "Independent web index with zero behavioral ad profiling.",
    searchUrl: "https://search.brave.com/search?q=",
    urlTemplate: "https://search.brave.com/search?q={searchTerms}",
  },
  {
    id: "Qwant",
    label: "Qwant",
    badge: "EU Privacy",
    tier: "private",
    tagline: "European privacy search with zero ad retargeting.",
    searchUrl: "https://www.qwant.com/?q=",
    urlTemplate: "https://www.qwant.com/?q={searchTerms}",
  },
  {
    id: "Google Classic (No AI)",
    label: "Google Classic (No AI)",
    badge: "Clean Web",
    tier: "classic",
    tagline: "Forces classic web links (?udm=14). Server query logging still applies.",
    searchUrl: "https://www.google.com/search?udm=14&q=",
    urlTemplate: "https://www.google.com/search?udm=14&q={searchTerms}",
  },
  {
    id: "Google",
    label: "Google",
    badge: "Standard",
    tier: "classic",
    tagline: "Full Google results protected by Homura Anti-AI Gemini removal.",
    searchUrl: "https://www.google.com/search?q=",
    urlTemplate: "https://www.google.com/search?q={searchTerms}",
  },
  {
    id: "Bing",
    label: "Bing",
    badge: "Standard",
    tier: "classic",
    tagline: "Microsoft results protected by Homura Anti-AI Copilot removal.",
    searchUrl: "https://www.bing.com/search?q=",
    urlTemplate: "https://www.bing.com/search?q={searchTerms}",
  },
]);

export function getSearchProvider(id) {
  return SEARCH_PROVIDERS.find((p) => p.id === id) || SEARCH_PROVIDERS[0];
}

export function buildSearchUrl(providerId, rawQuery) {
  const provider = getSearchProvider(providerId);
  return `${provider.searchUrl}${encodeURIComponent(String(rawQuery || "").trim())}`;
}

export const NEWS_TOPICS = Object.freeze([
  { id: "local", label: "Local Focus" },
  { id: "top", label: "Top Headlines" },
  { id: "tech", label: "Technology" },
  { id: "science", label: "Science" },
  { id: "gaming", label: "Gaming" },
  { id: "business", label: "Business" },
  { id: "sports", label: "Sports" },
  { id: "world", label: "World" },
]);

export const INTEREST_PRESETS = Object.freeze([
  "Technology",
  "Gaming",
  "Science",
  "Linux & Open Source",
  "Hardware",
  "Space",
  "World Politics",
  "Finance",
  "Sports",
  "Music",
  "Movies & TV",
  "Climate",
]);

export const CURATED_NEWS_SOURCES = Object.freeze([
  { id: "cbc", label: "CBC News", category: "Canada", feedUrl: "https://www.cbc.ca/webfeed/rss/rss-topstories", siteHost: "cbc.ca" },
  { id: "ctv", label: "CTV News", category: "Canada", feedUrl: "https://www.ctvnews.ca/rss/ctvnews-ca-top-stories-public-rss-1.822009", siteHost: "ctvnews.ca" },
  { id: "global", label: "Global News", category: "Canada", feedUrl: "https://globalnews.ca/feed/", siteHost: "globalnews.ca" },
  { id: "bbc", label: "BBC World", category: "World", feedUrl: "https://feeds.bbci.co.uk/news/world/rss.xml", siteHost: "bbc.com" },
  { id: "npr", label: "NPR", category: "World", feedUrl: "https://feeds.npr.org/1001/rss.xml", siteHost: "npr.org" },
  { id: "ap", label: "AP News", category: "World", feedUrl: "", siteHost: "apnews.com" },
  { id: "reuters", label: "Reuters", category: "World", feedUrl: "", siteHost: "reuters.com" },
  { id: "arstechnica", label: "Ars Technica", category: "Tech", feedUrl: "https://feeds.arstechnica.com/arstechnica/index", siteHost: "arstechnica.com" },
  { id: "theverge", label: "The Verge", category: "Tech", feedUrl: "https://www.theverge.com/rss/index.xml", siteHost: "theverge.com" },
  { id: "hn", label: "Hacker News", category: "Tech", feedUrl: "https://hnrss.org/frontpage", siteHost: "news.ycombinator.com" },
  { id: "nasa", label: "NASA News", category: "Science", feedUrl: "https://www.nasa.gov/rss/dyn/breaking_news.rss", siteHost: "nasa.gov" },
  { id: "pcgamer", label: "PC Gamer", category: "Gaming", feedUrl: "https://www.pcgamer.com/rss/", siteHost: "pcgamer.com" },
  { id: "ign", label: "IGN", category: "Gaming", feedUrl: "https://feeds.feedburner.com/ign/all", siteHost: "ign.com" },
]);

export function normalizeNewsSourceInput(rawInput, rawLabel = "") {
  const input = String(rawInput || "").trim();
  const explicitLabel = String(rawLabel || "").trim();
  if (!input) return null;
  if (/^[a-z][a-z0-9+.-]*:(?!\d|\s)/i.test(input) && !/^https?:\/\//i.test(input)) {
    return null;
  }

  if (/^https?:\/\//i.test(input)) {
    try {
      const parsed = new URL(input);
      if (parsed.protocol === "http:") parsed.protocol = "https:";
      const host = parsed.hostname.replace(/^www\./i, "");
      const looksFeed = /\/(feed|rss|atom|index\.xml)|\.xml$|\.rss$/i.test(parsed.pathname + parsed.search);
      return {
        kind: looksFeed ? "rss" : "domain",
        url: parsed.href,
        host,
        baseUrl: `${parsed.protocol}//${parsed.host}`,
        candidates: looksFeed
          ? [parsed.href]
          : [
              parsed.href,
              `${parsed.origin}/feed`,
              `${parsed.origin}/rss`,
              `${parsed.origin}/rss.xml`,
              `${parsed.origin}/feed.xml`,
              `${parsed.origin}/atom.xml`,
            ],
        label: explicitLabel || host,
      };
    } catch {
      return null;
    }
  }

  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(input) && !input.includes(" ")) {
    try {
      const parsed = new URL(`https://${input}`);
      const host = parsed.hostname.replace(/^www\./i, "");
      const hasPath = parsed.pathname && parsed.pathname !== "/";
      return {
        kind: hasPath ? "rss" : "domain",
        url: parsed.href,
        host,
        baseUrl: parsed.origin,
        candidates: hasPath
          ? [parsed.href, `${parsed.origin}/feed`, `${parsed.origin}/rss.xml`]
          : [
              `${parsed.origin}/feed`,
              `${parsed.origin}/rss`,
              `${parsed.origin}/rss.xml`,
              `${parsed.origin}/feed.xml`,
              `${parsed.origin}/atom.xml`,
            ],
        label: explicitLabel || host,
      };
    } catch {
      return null;
    }
  }

  return {
    kind: "outlet",
    url: input,
    query: `${input} news`,
    label: explicitLabel || input,
  };
}

export function extractAlternateRssFromHtml(htmlText, baseUrl) {
  if (!htmlText || typeof htmlText !== "string") return "";
  const linkTags = htmlText.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    if (!/rel=["'][^"']*alternate[^"']*["']/i.test(tag)) continue;
    if (!/type=["']application\/(rss|atom)\+xml["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch?.[1]) continue;
    try {
      const abs = new URL(hrefMatch[1].trim(), baseUrl).href;
      if (/^https:\/\//i.test(abs)) return abs;
    } catch {
      // ignore invalid URI
    }
  }
  return "";
}

function buildQueryUrls(queryText, feedTag, countryCode = "US", maxItems = 24, fallbackQuery = "") {
  const q = String(queryText || "").trim();
  const gl = /^[A-Z]{2}$/i.test(String(countryCode || "")) ? countryCode.toUpperCase() : "US";
  const altQ =
    String(fallbackQuery || "").trim() ||
    (/\s+(?:local\s+)?news$/i.test(q) ? q.replace(/\s+(?:local\s+)?news$/i, "").trim() : `${q} breaking news`);
  return {
    tag: feedTag,
    maxItems,
    primaryUrl: `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&count=30&format=rss&mkt=en-${gl}`,
    fallbackUrl: `https://www.bing.com/news/search?q=${encodeURIComponent(altQ)}&count=30&format=rss&mkt=en-${gl}`,
  };
}

/**
 * Build RSS/Atom query descriptors for the requested news scope, optional topic,
 * user-selected interests, and direct custom RSS feeds.
 */
export function buildRssFeedDescriptors(config = {}) {
  const city = String(config.city || "").trim() || "St. John's";
  const region = String(config.region || "").trim();
  const countryCode = String(config.country || "").trim();
  const countryName = normalizeCountryName(countryCode);
  const scope = ["city", "province", "blend", "national"].includes(config.newsScope)
    ? config.newsScope
    : region
      ? "blend"
      : "city";
  const topicId = String(config.activeTopic || "local").toLowerCase();
  const customKw = String(config.customTopicKeyword || "").trim();

  let topicPhrase = "";
  if (customKw) {
    topicPhrase = customKw;
  } else if (topicId !== "local" && topicId !== "top") {
    const found = NEWS_TOPICS.find((t) => t.id === topicId);
    if (found) topicPhrase = found.label;
  }

  const cleanRegion = region.replace(/\s*&\s*/g, " ").replace(/\s+/g, " ").trim();
  const shortRegion = cleanRegion ? cleanRegion.split(/\s+/)[0] : "";
  const cityGeo = region ? `${city} ${region}` : countryName ? `${city} ${countryName}` : city;
  const cityDisambig = cleanRegion ? `${city} ${shortRegion}` : countryName ? `${city} ${countryName}` : city;
  const cityFull = cleanRegion ? `${city} ${cleanRegion}` : cityDisambig;
  const regionGeo = region ? (countryName ? `${region} ${countryName}` : region) : cityGeo;
  const nationalGeo = countryName || region || city;

  const activeInterestFilter = String(config.activeInterestFilter || "").trim();
  const selectedSources = Array.isArray(config.selectedSources) ? config.selectedSources : [];
  const customFeeds = Array.isArray(config.customFeeds) ? config.customFeeds : [];
  const sourcesOnly =
    config.sourceMode === "sources_only" && (selectedSources.length > 0 || customFeeds.length > 0);

  const descriptors = [];
  if (activeInterestFilter) {
    descriptors.push({
      ...buildQueryUrls(`${activeInterestFilter} news`, activeInterestFilter, countryCode, 28, activeInterestFilter),
      isInterest: true,
    });
  } else if (!sourcesOnly) {
    if (scope === "city") {
      const q = topicPhrase ? `${cityDisambig} ${topicPhrase}` : cityDisambig;
      descriptors.push(buildQueryUrls(q, city, countryCode, 28, `${cityFull} news`));
      if (cleanRegion && !topicPhrase) {
        descriptors.push(buildQueryUrls(cityFull, city, countryCode, 20, cleanRegion));
      }
    } else if (scope === "province") {
      const label = region || city;
      const q = topicPhrase ? `${regionGeo} ${topicPhrase}` : `${regionGeo} news`;
      descriptors.push(buildQueryUrls(q, label, countryCode, 28, cleanRegion || regionGeo));
      if (cleanRegion && !topicPhrase) {
        descriptors.push(buildQueryUrls(cleanRegion, label, countryCode, 24, `${cleanRegion} news`));
      }
    } else if (scope === "national") {
      const q = topicPhrase ? `${nationalGeo} ${topicPhrase}` : `${nationalGeo} news`;
      descriptors.push(buildQueryUrls(q, nationalGeo, countryCode, 28, nationalGeo));
      descriptors.push(
        buildQueryUrls(
          topicPhrase ? `${nationalGeo} ${topicPhrase} news` : `${nationalGeo} breaking news`,
          nationalGeo,
          countryCode,
          24,
          nationalGeo
        )
      );
    } else {
      const cityQ = topicPhrase ? `${cityDisambig} ${topicPhrase}` : cityDisambig;
      descriptors.push(buildQueryUrls(cityQ, city, countryCode, 20, cityFull));
      if (region && region.toLowerCase() !== city.toLowerCase()) {
        const provQ = topicPhrase ? `${regionGeo} ${topicPhrase}` : `${cleanRegion || regionGeo}`;
        descriptors.push(buildQueryUrls(provQ, region, countryCode, 20, `${regionGeo} news`));
      }
      if (countryName) {
        descriptors.push(
          buildQueryUrls(
            topicPhrase ? `${countryName} ${topicPhrase}` : `${countryName} breaking news`,
            countryName,
            countryCode,
            20,
            `${countryName} news`
          )
        );
      }
    }
  }

  const interests = Array.isArray(config.interests) ? config.interests : [];
  if (!activeInterestFilter && !sourcesOnly) {
    for (const rawInterest of interests.slice(0, 8)) {
      const label = String(rawInterest || "").trim();
      if (!label) continue;
      descriptors.push({
        ...buildQueryUrls(`${label} news`, label, countryCode, 14),
        isInterest: true,
      });
    }
  }

  if (!activeInterestFilter) {
    for (const srcId of selectedSources.slice(0, 12)) {
      const meta = CURATED_NEWS_SOURCES.find((s) => s.id === srcId);
      if (!meta) continue;
      const siteUrls = buildQueryUrls(`site:${meta.siteHost} news`, meta.label, countryCode, 16, meta.label);
      if (meta.feedUrl) {
        descriptors.push({
          tag: meta.label,
          maxItems: 16,
          primaryUrl: meta.feedUrl,
          fallbackUrl: siteUrls.primaryUrl,
          isSource: true,
        });
      } else {
        descriptors.push({ ...siteUrls, isSource: true });
      }
    }
  }

  for (const rawFeed of customFeeds.slice(0, 10)) {
    const kind = typeof rawFeed === "object" ? String(rawFeed?.kind || "rss") : "rss";
    const urlStr = typeof rawFeed === "string" ? rawFeed.trim() : String(rawFeed?.url || "").trim();
    if (!urlStr) continue;
    const rawLabel = (typeof rawFeed === "object" && rawFeed?.label ? String(rawFeed.label).trim() : "") || "";

    if (kind === "outlet") {
      if (activeInterestFilter) continue;
      const q = /\.[a-z]{2,}$/i.test(urlStr) && !urlStr.includes(" ") ? `site:${urlStr} news` : `${urlStr} news`;
      descriptors.push({
        ...buildQueryUrls(q, rawLabel || urlStr, countryCode, 16, rawLabel || urlStr),
        isCustom: true,
      });
      continue;
    }

    if (!/^https:\/\//i.test(urlStr)) continue;
    let fallbackLabel = "RSS";
    try {
      fallbackLabel = new URL(urlStr).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    descriptors.push({
      tag: rawLabel || fallbackLabel,
      maxItems: 14,
      primaryUrl: urlStr,
      fallbackUrl: "",
      isCustom: true,
    });
  }

  return descriptors;
}

/**
 * Filter sponsored content and user-muted sources/keywords, deduplicate syndicated
 * stories across feeds, and preserve fresh chronological/blended ordering.
 */
export function dedupeAndFilterArticles(articles, options = {}) {
  const mutedSources = (Array.isArray(options.mutedSources) ? options.mutedSources : [])
    .map((s) => String(s || "").trim().toLowerCase())
    .filter(Boolean);
  const mutedKeywords = (Array.isArray(options.mutedKeywords) ? options.mutedKeywords : [])
    .map((k) => String(k || "").trim().toLowerCase())
    .filter(Boolean);
  const maxItems = Math.max(1, Math.min(80, Number(options.maxItems) || 48));
  const requireThumbnails = Boolean(options.requireThumbnails);

  const seenUrls = new Set();
  const seenTitles = new Set();
  const kept = [];

  for (const item of Array.isArray(articles) ? articles : []) {
    if (!item || !item.title || !item.url) continue;
    const cleanedTitle = cleanNewsHeadline(item.title, item.source);
    if (!cleanedTitle) continue;
    if (isSectionIndexHeadline(cleanedTitle, item.url)) continue;
    if (requireThumbnails && !sanitizeImageUrl(item.imageUrl)) continue;
    if (isSponsoredNewsItem(item)) continue;

    const srcLower = String(item.source || "").toLowerCase();
    let hostLower = "";
    let urlKey = item.url.toLowerCase();
    try {
      const parsed = new URL(item.url);
      hostLower = parsed.hostname.replace(/^www\./, "").toLowerCase();
      urlKey = /apiclick\.aspx/i.test(parsed.pathname)
        ? `${hostLower}${parsed.pathname}${parsed.search}`
        : `${hostLower}${parsed.pathname}`.replace(/\/+$/, "");
    } catch {
      // keep raw
    }

    if (mutedSources.some((m) => srcLower.includes(m) || (hostLower && hostLower.includes(m)))) {
      continue;
    }

    const hay = `${item.title} ${item.summary || ""}`.toLowerCase();
    if (mutedKeywords.some((kw) => hay.includes(kw))) {
      continue;
    }

    const titleStem = String(cleanedTitle)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 44);
    if (seenUrls.has(urlKey) || (titleStem.length >= 18 && seenTitles.has(titleStem))) {
      continue;
    }
    seenUrls.add(urlKey);
    if (titleStem.length >= 18) seenTitles.add(titleStem);
    kept.push(cleanedTitle === item.title ? item : { ...item, title: cleanedTitle });
  }

  kept.sort((a, b) => (Number(b.pubDateMs) || 0) - (Number(a.pubDateMs) || 0));
  return kept.slice(0, maxItems);
}

export function wmoWeatherInfo(code) {
  const n = Number(code);
  if (n === 0) return { label: "Clear", icon: "clear" };
  if (n >= 1 && n <= 2) return { label: "Partly cloudy", icon: "partly" };
  if (n === 3) return { label: "Overcast", icon: "cloudy" };
  if (n === 45 || n === 48) return { label: "Fog", icon: "fog" };
  if ((n >= 51 && n <= 67) || (n >= 80 && n <= 82)) return { label: "Rain", icon: "rain" };
  if ((n >= 71 && n <= 77) || n === 85 || n === 86) return { label: "Snow", icon: "snow" };
  if (n >= 95) return { label: "Storms", icon: "storm" };
  return { label: "Cloudy", icon: "partly" };
}

export function formatTemp(celsius, unit = "C") {
  if (!Number.isFinite(Number(celsius))) return "—";
  const val = unit === "F" ? Math.round((Number(celsius) * 9) / 5 + 32) : Math.round(Number(celsius));
  return `${val}°${unit === "F" ? "F" : "C"}`;
}

export function isSponsoredNewsItem(item) {
  const hay = `${item?.title || ""} ${item?.source || ""} ${item?.summary || ""}`;
  return /\b(sponsored|promoted|advertisement|ad choices|partner content)\b/i.test(hay);
}

/**
 * Strip duplicate trailing publisher suffixes ("Headline | Publisher" -> "Headline")
 * when the card metadata already renders the publisher badge cleanly above.
 */
export function cleanNewsHeadline(rawTitle, source = "") {
  let title = String(rawTitle || "").replace(/\s+/g, " ").trim();
  if (!title) return "";
  const src = String(source || "").replace(/\s+/g, " ").trim();
  if (src) {
    const srcLower = src.toLowerCase();
    for (const sep of [" | ", " — ", " – ", " - "]) {
      const idx = title.lastIndexOf(sep);
      if (idx > 14) {
        const tail = title.slice(idx + sep.length).trim();
        const tailLower = tail.toLowerCase();
        if (tailLower === srcLower || tailLower.includes(srcLower) || srcLower.includes(tailLower)) {
          title = title.slice(0, idx).trim();
          break;
        }
      }
    }
  }
  return title;
}

/**
 * Detect generic RSS section landing/index pages ("Canada News", "US & Canada News",
 * "Canada News Stories, Updates and/ad Headlines | Sun") that are not real stories.
 */
export function isSectionIndexHeadline(rawTitle, url = "") {
  const title = String(rawTitle || "").replace(/\s+/g, " ").trim();
  if (!title) return true;
  if (/\b(?:news\s+)?stories,\s*updates\s+(?:and|ad)\s+headlines\b/i.test(title)) {
    return true;
  }
  if (/^(?:(?:us|u\.s\.|canada|world|local|national|regional|top|latest|breaking|newfoundland(?:\s*(?:&|and)\s*labrador)?)\s*(?:&\s*(?:canada|world)\s*)?)+(?:news|headlines|top stories)(?:\s*[|\-–—:]\s*[^|]{1,40})?$/i.test(title)) {
    return true;
  }
  if (url) {
    try {
      const parsed = new URL(url);
      const pathClean = parsed.pathname.replace(/\/+$/, "").toLowerCase();
      if ((!pathClean || /^\/(?:news|canada|world|local|politics|sports|business)$/.test(pathClean)) && title.split(/\s+/).length <= 4) {
        return true;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return false;
}

/**
 * Unwrap tracking/click-redirect wrapper links from RSS feeds into direct target URLs.
 */
export function unwrapNewsRedirectUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  try {
    const normalized = rawUrl.trim().replace(/&amp;/g, "&");
    const parsed = new URL(normalized);
    if (parsed.hostname.endsWith("bing.com") && parsed.searchParams.has("url")) {
      const inner = parsed.searchParams.get("url");
      if (inner && /^https?:\/\//i.test(inner)) return inner;
    }
    return parsed.href;
  } catch {
    return "";
  }
}

export function formatRelativeTime(pubDateStr, nowMs = Date.now()) {
  const ts = Date.parse(pubDateStr || "");
  if (!Number.isFinite(ts)) return "Recent";
  const elapsedMs = nowMs - ts;
  if (elapsedMs < 60000) return "Just now";
  const diffMin = Math.round(elapsedMs / 60000);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

export function stripHtmlTags(raw) {
  return String(raw || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;(?:nbsp|#160);/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&(?:nbsp|#160);/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&(rsquo|lsquo);/gi, "'")
    .replace(/&(rdquo|ldquo);/gi, '"')
    .replace(/&(ndash|mdash);/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeImageUrl(url) {
  if (!url || typeof url !== "string") return "";
  const clean = url
    .trim()
    .replace(/&amp;/gi, "&")
    .replace(/&#x3a;/gi, ":")
    .replace(/&#x2f;/gi, "/");
  if (/^https:\/\//i.test(clean)) return clean;
  if (/^http:\/\//i.test(clean)) return `https://${clean.slice(7)}`;
  return "";
}

/**
 * Extract a publisher's primary thumbnail image from HTML meta/link/JSON-LD tags.
 */
export function extractOgImageFromHtml(html, baseUrl = "") {
  if (!html || typeof html !== "string") return "";
  const headSlice = html.slice(0, 120000);
  const candidates = [];

  for (const m of headSlice.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const keyMatch = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const key = keyMatch?.[1]?.trim().toLowerCase() || "";
    if (!key) continue;
    if (
      key === "og:image" ||
      key === "og:image:secure_url" ||
      key === "og:image:url" ||
      key === "twitter:image" ||
      key === "twitter:image:src"
    ) {
      const valMatch = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
      if (valMatch?.[1]) candidates.push(valMatch[1]);
    }
  }

  for (const m of headSlice.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (/\brel\s*=\s*["'][^"']*\bimage_src\b[^"']*["']/i.test(tag)) {
      const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (hrefMatch?.[1]) candidates.push(hrefMatch[1]);
    }
  }

  for (const raw of candidates) {
    const decoded = String(raw || "").trim().replace(/&amp;/gi, "&");
    if (!decoded || /^data:/i.test(decoded)) continue;
    if (/\b(1x1|spacer|blank\.gif|favicon)\b/i.test(decoded)) continue;
    try {
      const resolved = baseUrl ? new URL(decoded, baseUrl).href : decoded;
      const safe = sanitizeImageUrl(resolved);
      if (safe) return safe;
    } catch {
      // ignore invalid URL
    }
  }
  return "";
}

export function buildFallbackBriefing(location, unit = "C") {
  const city = location?.city || "Your Area";
  const region = location?.region ? `${city}, ${location.region}` : city;
  return {
    locationLabel: region,
    offline: true,
    weather: {
      tempLabel: formatTemp(2, unit),
      highLabel: formatTemp(5, unit),
      lowLabel: formatTemp(-2, unit),
      condition: "Clear",
      icon: "partly",
    },
    articles: [
      {
        title: `Live local headlines for ${city} load when connected`,
        summary: "Headlines and weather use cookie-free regional RSS & Open-Meteo queries with zero tracking cookies or history saved.",
        source: "Homura Briefing",
        publishedAgo: "Offline preview",
        url: `https://www.startpage.com/do/search?query=${encodeURIComponent(`${city} local news`)}`,
        imageUrl: "",
        accentTone: "ember",
      },
      {
        title: `${region} Weather & Coastal Conditions`,
        summary: "Click the location pin at the top right to customize your city or switch between °C and °F.",
        source: "Open-Meteo",
        publishedAgo: "Local config",
        url: `https://www.startpage.com/do/search?query=${encodeURIComponent(`${city} weather`)}`,
        imageUrl: "",
        accentTone: "sky",
      },
      {
        title: `Regional Transit, Municipal & Community Updates — ${city}`,
        summary: "Search directly via Startpage or click Refresh once connected for today's headlines.",
        source: "Regional Desk",
        publishedAgo: "Offline preview",
        url: `https://www.startpage.com/do/search?query=${encodeURIComponent(`${city} news`)}`,
        imageUrl: "",
        accentTone: "violet",
      },
      {
        title: "Zero Telemetry, Zero Sponsored Cards Guaranteed",
        summary: "Sponsored RSS entries and click-redirect trackers are automatically stripped before rendering.",
        source: "Privacy Guard",
        publishedAgo: "Active",
        url: "about:settings",
        imageUrl: "",
        accentTone: "crimson",
      },
      {
        title: `${city} Arts, Harbor Events & Cultural Listings`,
        summary: "Live community calendars and civic announcements appear automatically when online.",
        source: "City Guide",
        publishedAgo: "Offline preview",
        url: `https://www.startpage.com/do/search?query=${encodeURIComponent(`${city} events`)}`,
        imageUrl: "",
        accentTone: "ember",
      },
      {
        title: "Hardware Video Decode & Streaming Shield Enabled",
        summary: "Audio and video tabs stay uninterrupted while idle background tabs hibernate to 0M.",
        source: "Performance",
        publishedAgo: "Active",
        url: "about:settings",
        imageUrl: "",
        accentTone: "sky",
      },
      {
        title: "Anti-AI Shield & uBlock Filters Active",
        summary: "Google Gemini boxes and popup annoyances are hidden prior to layout paint.",
        source: "Shield",
        publishedAgo: "Active",
        url: "about:settings",
        imageUrl: "",
        accentTone: "violet",
      },
    ],
  };
}
