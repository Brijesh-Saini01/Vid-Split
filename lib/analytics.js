export const GA_MEASUREMENT_ID = (
  process.env.NEXT_PUBLIC_GA_ID || "G-ZRT59LVJK3"
).trim();

const VALID_GA_ID_PATTERN = /^G-[A-Z0-9]+$/i;
export const IS_VALID_GA_ID = VALID_GA_ID_PATTERN.test(GA_MEASUREMENT_ID);

const SENSITIVE_KEY_PATTERN =
  /email|pass|token|secret|jwt|auth|cookie|phone|name|subject|message|address|url|path|code|title|handle|bio|location/i;

const EMAIL_VALUE_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const URL_VALUE_PATTERN = /^https?:\/\//i;

let lastTrackedPath = "";

function isBrowser() {
  return typeof window !== "undefined";
}

function ensureGtag() {
  if (!isBrowser() || !IS_VALID_GA_ID) return null;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }
  if (!window.__vidsplitGaConfigured) {
    window.__vidsplitGaConfigured = true;
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID, {
      send_page_view: false,
      anonymize_ip: true,
    });
  }
  return window.gtag;
}

/**
 * Strip query strings, hashes, and dynamic reset tokens from paths
 * so sensitive values like ?token=... or ?code=... are never sent to GA4.
 */
export function sanitizePagePath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath.trim()) return "/";
  const withoutQuery = rawPath.split("?")[0].split("#")[0].trim() || "/";
  if (/^\/reset-password\/.+$/i.test(withoutQuery)) {
    return "/reset-password/[token]";
  }
  return withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
}

/**
 * Drop any key or string value that could carry PII, credentials, URLs, or tokens.
 */
export function sanitizeEventParams(params = {}) {
  const safe = {};
  if (!params || typeof params !== "object") return safe;

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;

    // Allow GA4 control key `transport_type` and standard `method` / `form_name`.
    const isAllowedStandardKey = key === "transport_type" || key === "method" || key === "form_name";
    if (!isAllowedStandardKey && SENSITIVE_KEY_PATTERN.test(key)) continue;

    if (typeof value === "number") {
      if (Number.isFinite(value)) safe[key] = value;
      continue;
    }

    if (typeof value === "boolean") {
      safe[key] = value;
      continue;
    }

    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) continue;
      if (EMAIL_VALUE_PATTERN.test(trimmed)) continue;
      if (URL_VALUE_PATTERN.test(trimmed)) continue;
      safe[key] = trimmed.slice(0, 64);
    }
  }

  return safe;
}

/**
 * Track a deduplicated GA4 page_view event.
 * Never throws if GA is blocked, offline, or not yet loaded.
 */
export function pageview(rawPath) {
  if (!GA_MEASUREMENT_ID || !isBrowser()) return false;
  try {
    const cleanPath = sanitizePagePath(rawPath);
    if (cleanPath === lastTrackedPath) return false;

    const gtag = ensureGtag();
    if (!gtag) return false;

    lastTrackedPath = cleanPath;
    gtag("event", "page_view", {
      page_path: cleanPath,
      page_location: `${window.location.origin}${cleanPath}`,
      page_title: typeof document !== "undefined" ? document.title : "VidSplit",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reset the in-memory pageview dedupe cache (for unit tests only).
 */
export function __resetLastTrackedPath() {
  lastTrackedPath = "";
}

/**
 * Track a custom or recommended GA4 event safely with PII stripping.
 */
export function trackEvent(eventName, params = {}) {
  if (!GA_MEASUREMENT_ID || !isBrowser() || !eventName) return false;
  try {
    const gtag = ensureGtag();
    if (!gtag) return false;

    const safeParams = sanitizeEventParams(params);
    gtag("event", String(eventName), safeParams);
    return true;
  } catch {
    return false;
  }
}

export function trackSignUp(method = "email") {
  return trackEvent("sign_up", { method, transport_type: "beacon" });
}

export function trackLogin(method = "email") {
  return trackEvent("login", { method, transport_type: "beacon" });
}

export function trackLogout() {
  return trackEvent("logout", { transport_type: "beacon" });
}

export function trackVideoUpload({ fileExtension = "", fileSizeBytes = 0 } = {}) {
  const safeExt = String(fileExtension || "")
    .replace(/^\./, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase()
    .slice(0, 12);
  const sizeMb =
    Number.isFinite(Number(fileSizeBytes)) && Number(fileSizeBytes) > 0
      ? Math.round((Number(fileSizeBytes) / (1024 * 1024)) * 100) / 100
      : 0;

  return trackEvent("video_upload", {
    ...(safeExt ? { file_extension: safeExt } : {}),
    file_size_mb: sizeMb,
  });
}

export function trackVideoSplit({ sourceType = "", clipDuration = 0, clipCount = 0 } = {}) {
  return trackEvent("video_split", {
    source_type: String(sourceType || "").toLowerCase(),
    clip_duration_sec: Number(clipDuration) || 0,
    clip_count: Number(clipCount) || 0,
  });
}

export function trackYouTubeDownload({ format = "mp4", quality = "best", isPlaylist = false, itemCount = 1 } = {}) {
  return trackEvent("youtube_download", {
    media_format: String(format || "mp4").toLowerCase(),
    media_quality: String(quality || "best").toLowerCase(),
    is_playlist: Boolean(isPlaylist),
    item_count: Math.max(1, Number(itemCount) || 1),
  });
}

export function trackPasswordReset() {
  return trackEvent("password_reset", { method: "reset_token" });
}

export function trackContactSubmit() {
  return trackEvent("contact_submit", { form_name: "contact_us" });
}
