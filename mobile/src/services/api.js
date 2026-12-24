import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";

const TOKEN_KEY = "vidsplit_mobile_token";
const VIDEO_API_URL_KEY = "vidsplit_mobile_video_api_url";
const LEGACY_API_URL_KEY = "vidsplit_mobile_api_url";
const AUTH_API_URL_KEY = "vidsplit_mobile_auth_api_url";
const LOCAL_SPLIT_JOBS_KEY = "vidsplit_mobile_local_split_jobs";

const EXTRA = Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};

export const VIDEO_API_URL = String(
  process.env.EXPO_PUBLIC_VIDEO_API_URL ||
    EXTRA.videoApiUrl ||
    EXTRA.apiUrl ||
    "https://vidsplit-d0rp.onrender.com"
)
  .trim()
  .replace(/\/+$/, "");

export const VIDEO_WS_URL = String(
  process.env.EXPO_PUBLIC_VIDEO_WS_URL ||
    EXTRA.videoWsUrl ||
    EXTRA.wsUrl ||
    "wss://vidsplit-d0rp.onrender.com"
)
  .trim()
  .replace(/\/+$/, "");

export const DEFAULT_AUTH_API_URL = String(
  process.env.EXPO_PUBLIC_AUTH_API_URL || EXTRA.authApiUrl || ""
)
  .trim()
  .replace(/\/+$/, "");

// Backwards-compatible aliases
export const DEFAULT_API_URL = VIDEO_API_URL;
export const DEFAULT_WS_URL = VIDEO_WS_URL;

const SUPPORTED_SPLIT_EXTS = new Set([
  "mp4",
  "mkv",
  "avi",
  "mov",
  "webm",
  "flv",
  "wmv",
  "ts",
  "mpeg",
  "mpg",
]);

const DEFAULT_TIMEOUT_MS = 60000;
const LONG_TIMEOUT_MS = 120000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function isLocalDevUrl(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|10\.0\.3\.2)(:\d+)?(\/|$)/i.test(
    String(url || "").trim()
  );
}

function normalizeUrlInput(url) {
  let cleaned = String(url || "").trim().replace(/\/+$/, "");
  if (!cleaned) return "";
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  return cleaned;
}

export function toWsUrl(httpUrl) {
  const normalized = normalizeUrlInput(httpUrl || VIDEO_API_URL) || VIDEO_API_URL;
  if (/^https:\/\//i.test(normalized)) {
    return normalized.replace(/^https:\/\//i, "wss://");
  }
  if (/^http:\/\//i.test(normalized)) {
    return normalized.replace(/^http:\/\//i, "ws://");
  }
  return VIDEO_WS_URL;
}

export function getDefaultVideoApiUrl() {
  return VIDEO_API_URL;
}

export function getDefaultWsUrl() {
  return VIDEO_WS_URL;
}

export function getDefaultApiUrl() {
  return VIDEO_API_URL;
}

export function getDefaultAuthApiUrl() {
  return isLocalDevUrl(DEFAULT_AUTH_API_URL) ? "" : DEFAULT_AUTH_API_URL;
}

export async function getVideoApiBaseUrl() {
  const stored =
    (await AsyncStorage.getItem(VIDEO_API_URL_KEY)) ||
    (await AsyncStorage.getItem(LEGACY_API_URL_KEY));
  const normalized = normalizeUrlInput(stored);
  if (!normalized || isLocalDevUrl(normalized)) {
    if (stored && isLocalDevUrl(normalized)) {
      await AsyncStorage.multiRemove([VIDEO_API_URL_KEY, LEGACY_API_URL_KEY]).catch(() => {});
    }
    return VIDEO_API_URL;
  }
  return normalized;
}

export async function setVideoApiBaseUrl(url) {
  const normalized = normalizeUrlInput(url);
  if (!normalized) {
    await AsyncStorage.multiRemove([VIDEO_API_URL_KEY, LEGACY_API_URL_KEY]).catch(() => {});
    return VIDEO_API_URL;
  }
  await AsyncStorage.setItem(VIDEO_API_URL_KEY, normalized);
  return normalized;
}

export async function getVideoWsBaseUrl() {
  const videoBase = await getVideoApiBaseUrl();
  if (videoBase === VIDEO_API_URL) return VIDEO_WS_URL;
  return toWsUrl(videoBase);
}

export async function getAuthApiBaseUrl() {
  const stored = await AsyncStorage.getItem(AUTH_API_URL_KEY);
  const normalized = normalizeUrlInput(stored);
  if (normalized) {
    if (isLocalDevUrl(normalized)) {
      await AsyncStorage.removeItem(AUTH_API_URL_KEY).catch(() => {});
    } else {
      return normalized;
    }
  }
  return getDefaultAuthApiUrl();
}

export async function setAuthApiBaseUrl(url) {
  const normalized = normalizeUrlInput(url);
  if (!normalized) {
    await AsyncStorage.removeItem(AUTH_API_URL_KEY);
    return getDefaultAuthApiUrl();
  }
  await AsyncStorage.setItem(AUTH_API_URL_KEY, normalized);
  return normalized;
}

// Legacy aliases kept for compatibility
export const getApiBaseUrl = getVideoApiBaseUrl;
export const setApiBaseUrl = setVideoApiBaseUrl;
export const getWsBaseUrl = getVideoWsBaseUrl;

export async function getStoredToken() {
  return (await AsyncStorage.getItem(TOKEN_KEY)) || "";
}

export async function setStoredToken(token) {
  if (!token) {
    await AsyncStorage.removeItem(TOKEN_KEY);
    return;
  }
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

function parseResponseText(text, status, ok) {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const trimmed = String(text || "").trim();
    if (/Cannot\s+(GET|POST|PUT|PATCH|DELETE)\s+\//i.test(trimmed)) {
      return {
        isExpress404: true,
        message: "Requested route is not available on this server.",
      };
    }
    if (/502 Bad Gateway|503 Service|Application failed to respond|Render/i.test(trimmed)) {
      return {
        isColdStartHtml: true,
        message: "Server is waking up. Please wait a moment and try again.",
      };
    }
    return {
      message: ok
        ? "Unexpected response format from server."
        : `Server returned an unexpected response (${status}).`,
    };
  }
}

function buildFriendlyNetworkError(err, baseUrl) {
  if (err?.code === "AUTH_URL_MISSING") {
    return err;
  }

  if (err?.name === "AbortError") {
    const timeoutErr = new Error(
      `Connection to ${baseUrl} timed out. If the server was sleeping, please retry in a few seconds.`
    );
    timeoutErr.code = "TIMEOUT";
    return timeoutErr;
  }

  const msg = String(err?.message || "");
  if (
    /Network request failed|Failed to fetch|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|NetworkError/i.test(
      msg
    )
  ) {
    const netErr = new Error(
      `Cannot reach ${baseUrl}. Check your internet connection or verify the server URL.`
    );
    netErr.code = "NETWORK_ERROR";
    return netErr;
  }

  return err instanceof Error ? err : new Error(msg || "Request failed.");
}

async function fetchWithRetry(
  url,
  options = {},
  { timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1, onStatus } = {}
) {
  let lastError = null;
  const maxAttempts = Math.max(1, retries + 1);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (RETRYABLE_STATUSES.has(res.status) && attempt < maxAttempts) {
        onStatus?.("Server is waking up, retrying...");
        await new Promise((r) => setTimeout(r, 2500 * attempt));
        continue;
      }

      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < maxAttempts) {
        onStatus?.("Waking up server, retrying...");
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
    }
  }

  throw lastError;
}

async function executeJsonRequest(baseUrl, path, options = {}) {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retries = 1,
    onStatus,
    includeAuth = false,
    ...fetchOptions
  } = options;

  const headers = {
    ...(fetchOptions.headers || {}),
  };

  if (includeAuth) {
    const token = await getStoredToken();
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let res;
  try {
    res = await fetchWithRetry(
      `${baseUrl}${path}`,
      { ...fetchOptions, headers },
      { timeoutMs, retries, onStatus }
    );
  } catch (err) {
    throw buildFriendlyNetworkError(err, baseUrl);
  }

  const rawText = await res.text();
  const data = parseResponseText(rawText, res.status, res.ok);

  if (!res.ok) {
    const message = data.message || data.error || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

/**
 * Sends an authenticated JSON request to AUTH_API_URL (the Vercel Next.js API).
 */
export async function authRequest(path, options = {}) {
  const authBaseUrl = await getAuthApiBaseUrl();
  if (!authBaseUrl) {
    const err = new Error(
      "Auth Server URL (Vercel Next.js deployment) is not configured yet. Deploy E:\\VidSplit\\vidsplit to Vercel and paste your https://your-app.vercel.app URL in Account -> Server Connection."
    );
    err.code = "AUTH_URL_MISSING";
    throw err;
  }

  return executeJsonRequest(authBaseUrl, path, {
    ...options,
    includeAuth: true,
  });
}

/**
 * Sends a request to VIDEO_API_URL (the Render Express Video Splitter backend).
 */
export async function videoRequest(path, options = {}) {
  const videoBaseUrl = await getVideoApiBaseUrl();
  return executeJsonRequest(videoBaseUrl, path, {
    ...options,
    includeAuth: false,
  });
}

export async function testVideoServerConnection(onStatus) {
  const videoBaseUrl = await getVideoApiBaseUrl();
  onStatus?.("Connecting to Render Video Splitter (waking if asleep)...");
  let res;
  try {
    res = await fetchWithRetry(
      `${videoBaseUrl}/cancel/__probe__`,
      { method: "POST" },
      { timeoutMs: DEFAULT_TIMEOUT_MS, retries: 1, onStatus }
    );
  } catch (err) {
    throw buildFriendlyNetworkError(err, videoBaseUrl);
  }

  const text = await res.text();
  const data = parseResponseText(text, res.status, res.ok);
  if (res.status === 400 && data?.error === "Unknown task") {
    return {
      ok: true,
      videoApiUrl: videoBaseUrl,
      videoWsUrl: toWsUrl(videoBaseUrl),
    };
  }
  throw new Error(
    `Connected to ${videoBaseUrl}, but it did not respond like the VidSplit Express server (status ${res.status}).`
  );
}

export async function testAuthServerConnection(onStatus) {
  const authBaseUrl = await getAuthApiBaseUrl();
  if (!authBaseUrl) {
    const err = new Error(
      "Enter your deployed Vercel Next.js URL first (e.g. https://vidsplit.vercel.app)."
    );
    err.code = "AUTH_URL_MISSING";
    throw err;
  }

  onStatus?.("Checking Vercel Next.js Auth API...");
  const oauthStatus = await authRequest("/api/auth/oauth/status", {
    method: "GET",
    timeoutMs: 30000,
    retries: 1,
    onStatus,
  });

  if (typeof oauthStatus?.google !== "boolean") {
    throw new Error(
      `Connected to ${authBaseUrl}, but /api/auth/oauth/status returned an unexpected payload.`
    );
  }

  let user = null;
  try {
    const meData = await authRequest("/api/auth/me", { method: "GET", retries: 0 });
    user = meData.user || null;
  } catch (err) {
    if (err.status !== 401) throw err;
  }

  return {
    ok: true,
    authApiUrl: authBaseUrl,
    googleConfigured: Boolean(oauthStatus.google),
    user,
  };
}

export async function warmUpServer(onStatus) {
  const baseUrl = await getVideoApiBaseUrl();
  try {
    await fetchWithRetry(
      `${baseUrl}/cancel/__warmup__`,
      { method: "POST" },
      { timeoutMs: DEFAULT_TIMEOUT_MS, retries: 1, onStatus }
    );
  } catch {
    // Upload call below will surface real connectivity errors if offline.
  }
}

export async function resolvePublicUrl(relativeOrAbsoluteUrl) {
  if (!relativeOrAbsoluteUrl) return "";
  if (/^https?:\/\//i.test(relativeOrAbsoluteUrl)) return relativeOrAbsoluteUrl;
  const authBase = await getAuthApiBaseUrl();
  const baseUrl = authBase || (await getVideoApiBaseUrl());
  const suffix = relativeOrAbsoluteUrl.startsWith("/")
    ? relativeOrAbsoluteUrl
    : `/${relativeOrAbsoluteUrl}`;
  return `${baseUrl}${suffix}`;
}

// ---------------------------------------------------------------------------
// Auth & Account API (routed to AUTH_API_URL - Vercel Next.js API)
// ---------------------------------------------------------------------------

export async function loginUser({ email, password }) {
  const data = await authRequest("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (data.token) {
    await setStoredToken(data.token);
  }
  return data;
}

export async function registerUser({ name, email, phone, password, defaultClipDuration }) {
  const data = await authRequest("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, phone, password, defaultClipDuration }),
  });
  if (data.token) {
    await setStoredToken(data.token);
  }
  return data;
}

export async function fetchCurrentUser() {
  const authBaseUrl = await getAuthApiBaseUrl();
  if (!authBaseUrl) return null;

  try {
    const data = await authRequest("/api/auth/me", { method: "GET" });
    return data.user || null;
  } catch (err) {
    if (err.status === 401 || err.code === "AUTH_URL_MISSING") return null;
    throw err;
  }
}

export async function fetchOAuthStatus() {
  const authBaseUrl = await getAuthApiBaseUrl();
  if (!authBaseUrl) return null;
  return authRequest("/api/auth/oauth/status", { method: "GET", retries: 0 });
}

export async function buildMobileOAuthUrl(provider) {
  const authBaseUrl = await getAuthApiBaseUrl();
  if (!authBaseUrl) {
    throw new Error(
      "Auth Server URL (Vercel Next.js deployment) is not configured yet. Set it in Account -> Server Connection."
    );
  }
  const redirect = "vidsplit://auth-callback";
  return `${authBaseUrl}/api/auth/oauth/${provider}?mobileRedirect=${encodeURIComponent(redirect)}`;
}

export async function updateUserProfile(payload) {
  const data = await authRequest("/api/auth/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (data.token) {
    await setStoredToken(data.token);
  }
  return data;
}

export async function logoutUser() {
  const authBaseUrl = await getAuthApiBaseUrl();
  if (authBaseUrl) {
    try {
      await authRequest("/api/auth/logout", { method: "POST", retries: 0, timeoutMs: 10000 });
    } catch {
      // Clear local token even if server is unreachable.
    }
  }
  await setStoredToken("");
}

// ---------------------------------------------------------------------------
// Split Jobs History (Vercel DB when signed in, AsyncStorage fallback on device)
// ---------------------------------------------------------------------------

export async function loadLocalSplitJobs() {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_SPLIT_JOBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveLocalSplitJob(job) {
  if (!job) return [];
  const existing = await loadLocalSplitJobs();
  const next = [job, ...existing.filter((item) => String(item._id) !== String(job._id))].slice(0, 30);
  await AsyncStorage.setItem(LOCAL_SPLIT_JOBS_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}

export async function clearLocalSplitJobs() {
  await AsyncStorage.removeItem(LOCAL_SPLIT_JOBS_KEY).catch(() => {});
}

export async function fetchVideoJobs() {
  const authBaseUrl = await getAuthApiBaseUrl();
  const token = await getStoredToken();

  if (authBaseUrl && token) {
    try {
      const data = await authRequest(`/api/video-jobs?ts=${Date.now()}`, { method: "GET" });
      const localJobs = await loadLocalSplitJobs();
      const remoteJobs = Array.isArray(data.jobs) ? data.jobs : [];
      return {
        authenticated: true,
        jobs: remoteJobs.length > 0 ? remoteJobs : localJobs,
      };
    } catch (err) {
      if (err.status !== 401) throw err;
    }
  }

  const localJobs = await loadLocalSplitJobs();
  return {
    authenticated: false,
    jobs: localJobs,
  };
}

export async function clearVideoJobs() {
  await clearLocalSplitJobs();
  const authBaseUrl = await getAuthApiBaseUrl();
  const token = await getStoredToken();
  if (authBaseUrl && token) {
    return authRequest("/api/video-jobs", { method: "DELETE" });
  }
  return { ok: true };
}

export async function saveVideoJob(payload) {
  const localJob = {
    _id: payload.taskId || `render-${Date.now()}`,
    title: payload.title || "VidSplit job",
    sourceType: payload.sourceType || "upload",
    sourceValue: payload.sourceValue || "",
    chunkDuration: payload.chunkDuration || 30,
    status: payload.status || "completed",
    outputDir: payload.outputDir || "",
    clips: Array.isArray(payload.clips) ? payload.clips : [],
    createdAt: new Date().toISOString(),
  };

  await saveLocalSplitJob(localJob);

  const authBaseUrl = await getAuthApiBaseUrl();
  const token = await getStoredToken();
  if (authBaseUrl && token) {
    try {
      return await authRequest("/api/video-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      // Keep local device record if cloud job sync fails.
    }
  }

  return { job: localJob, clips: localJob.clips };
}

// ---------------------------------------------------------------------------
// Video Splitting API (routed to VIDEO_API_URL - Render Express + WebSocket)
// ---------------------------------------------------------------------------

async function ensureUploadableUriWithExtension(fileUri, fileName) {
  const uriExtMatch = /\.([a-z0-9]{2,5})(?:\?.*)?$/i.exec(fileUri || "");
  const nameExtMatch = /\.([a-z0-9]{2,5})$/i.exec(fileName || "");
  const ext = (uriExtMatch?.[1] || nameExtMatch?.[1] || "mp4").toLowerCase();

  if (!SUPPORTED_SPLIT_EXTS.has(ext)) {
    throw new Error(
      `Unsupported format (.${ext}). Supported formats: ${Array.from(SUPPORTED_SPLIT_EXTS).join(", ").toUpperCase()}.`
    );
  }

  if (uriExtMatch && SUPPORTED_SPLIT_EXTS.has(uriExtMatch[1].toLowerCase())) {
    return { uploadUri: fileUri, cleanupUri: null };
  }

  const baseSafe = String(fileName || `video.${ext}`)
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.[^.]+$/, "");
  const tempUri = `${FileSystem.cacheDirectory}upload_${Date.now()}_${baseSafe}.${ext}`;
  await FileSystem.copyAsync({ from: fileUri, to: tempUri });
  return { uploadUri: tempUri, cleanupUri: tempUri };
}

export async function startMultipartSplit({
  fileUri,
  fileName,
  mimeType,
  chunkDuration,
  onStatus,
}) {
  const baseUrl = await getVideoApiBaseUrl();
  onStatus?.("Waking up Render video server before upload...");
  await warmUpServer(onStatus);

  const { uploadUri, cleanupUri } = await ensureUploadableUriWithExtension(fileUri, fileName);
  try {
    onStatus?.("Uploading video to Render server...");
    const result = await FileSystem.uploadAsync(`${baseUrl}/split`, uploadUri, {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "video",
      mimeType: mimeType || "video/mp4",
      parameters: {
        chunkDuration: String(chunkDuration || 30),
      },
    });

    const data = parseResponseText(
      result.body,
      result.status,
      result.status >= 200 && result.status < 300
    );
    if (result.status < 200 || result.status >= 300) {
      throw new Error(data.error || data.message || `Video upload failed (${result.status}).`);
    }
    if (!data.taskId) {
      throw new Error("Render server started upload but did not return a taskId.");
    }

    return { ...data, backendMode: "express-splitter" };
  } catch (err) {
    throw buildFriendlyNetworkError(err, baseUrl);
  } finally {
    if (cleanupUri) {
      FileSystem.deleteAsync(cleanupUri, { idempotent: true }).catch(() => {});
    }
  }
}

export async function startLocalOrYoutubeSplit(payload, { onStatus } = {}) {
  const mode = payload?.mode || "youtube";
  if (mode === "youtube") {
    const data = await videoRequest("/youtube", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: payload.url,
        chunkDuration: Number(payload.chunkDuration) || 30,
      }),
      timeoutMs: LONG_TIMEOUT_MS,
      retries: 1,
      onStatus,
    });
    return { ...data, backendMode: "express-splitter" };
  }

  if (mode === "local") {
    const data = await videoRequest("/split-local", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filePath: payload.filePath,
        chunkDuration: Number(payload.chunkDuration) || 30,
      }),
      timeoutMs: DEFAULT_TIMEOUT_MS,
      retries: 1,
      onStatus,
    });
    return { ...data, backendMode: "express-splitter" };
  }

  throw new Error(`Unsupported split mode: ${mode}`);
}

export async function cancelSplitTask(taskId) {
  if (!taskId) throw new Error("Missing taskId to cancel.");
  return videoRequest(`/cancel/${encodeURIComponent(taskId)}`, {
    method: "POST",
    retries: 0,
    timeoutMs: 15000,
  });
}

export function normalizeTaskClips(clips = [], taskId = "") {
  if (!Array.isArray(clips)) return [];
  return clips.map((clip, idx) => {
    if (typeof clip === "string") {
      return {
        _id: `${taskId || "task"}-clip-${idx + 1}`,
        sequence: idx + 1,
        name: clip,
        filePath: "",
        publicUrl: "",
        duration: 0,
        sizeBytes: 0,
      };
    }
    return {
      _id: clip._id || `${taskId || "task"}-clip-${idx + 1}`,
      sequence: clip.sequence ?? idx + 1,
      name: clip.name || `reels${idx + 1}.mp4`,
      filePath: clip.filePath || "",
      publicUrl: clip.publicUrl || "",
      duration: clip.duration || 0,
      sizeBytes: clip.sizeBytes || 0,
    };
  });
}

/**
 * Connects to Render Express WebSocket at `wss://vidsplit-d0rp.onrender.com/<taskId>`
 * and automatically reconnects with exponential backoff until the task finishes,
 * fails, or is cancelled.
 */
export function subscribeToSplitTask(
  taskId,
  { onUpdate, onConnectionChange, onComplete, onError } = {}
) {
  let closedManually = false;
  let settled = false;
  let ws = null;
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  let receivedAnyPayload = false;
  const maxReconnectAttempts = 6;

  const cleanup = () => {
    closedManually = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {
        // Ignore close errors
      }
      ws = null;
    }
  };

  const connect = async () => {
    if (closedManually || settled) return;

    let wsBase;
    try {
      wsBase = await getVideoWsBaseUrl();
    } catch {
      wsBase = VIDEO_WS_URL;
    }

    const wsUrl = `${wsBase}/${encodeURIComponent(taskId)}`;
    onConnectionChange?.(reconnectAttempts > 0 ? "reconnecting" : "connecting");

    try {
      ws = new WebSocket(wsUrl);
    } catch (err) {
      if (!settled && !closedManually) {
        settled = true;
        onError?.(new Error(err?.message || "Could not open WebSocket connection."));
      }
      return;
    }

    ws.onopen = () => {
      if (closedManually || settled) return;
      reconnectAttempts = 0;
      onConnectionChange?.("connected");
    };

    ws.onmessage = (event) => {
      if (closedManually || settled) return;
      receivedAnyPayload = true;
      reconnectAttempts = 0;

      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }

      const normalizedClips = normalizeTaskClips(payload.clips, taskId);
      const taskState = {
        taskId,
        status: payload.status || "running",
        progress: Number.isFinite(payload.progress) ? payload.progress : 0,
        message: payload.message || "Processing video...",
        clips: normalizedClips,
        outputDir: payload.outputDir || "",
        timeRemaining: payload.timeRemaining ?? null,
        totalSegments: payload.totalSegments ?? 0,
        segmentsDone: payload.segmentsDone ?? 0,
      };

      onUpdate?.(taskState);

      if (taskState.status === "done") {
        settled = true;
        cleanup();
        onComplete?.(taskState);
      } else if (taskState.status === "error") {
        settled = true;
        cleanup();
        onError?.(new Error(taskState.message || "Video split failed."));
      } else if (taskState.status === "cancelled") {
        settled = true;
        cleanup();
        onError?.(new Error("Task was cancelled."));
      }
    };

    ws.onerror = () => {
      // onclose handles reconnection and error reporting
    };

    ws.onclose = () => {
      if (closedManually || settled) return;

      if (reconnectAttempts >= maxReconnectAttempts) {
        settled = true;
        onConnectionChange?.("disconnected");
        onError?.(
          new Error(
            receivedAnyPayload
              ? "Live WebSocket connection lost and could not reconnect. On Render free tier, server restarts clear active in-memory tasks."
              : "Task WebSocket closed immediately. The task may have ended or the Render server restarted."
          )
        );
        return;
      }

      reconnectAttempts += 1;
      onConnectionChange?.("reconnecting");
      const delayMs = Math.min(8000, 1000 * 2 ** (reconnectAttempts - 1));
      reconnectTimer = setTimeout(connect, delayMs);
    };
  };

  connect();
  return cleanup;
}

// ---------------------------------------------------------------------------
// Next.js Download / History / Contact APIs (routed to AUTH_API_URL)
// ---------------------------------------------------------------------------

export async function fetchMediaInfo(platform, url, mode = "auto") {
  return authRequest(
    `/api/download/${platform}?url=${encodeURIComponent(url)}&mode=${encodeURIComponent(mode)}`,
    { method: "GET" }
  );
}

export async function startMediaDownload(
  platform,
  { url, quality, format, mode = "auto", selectedIndices, prefetchedInfo }
) {
  return authRequest(`/api/download/${platform}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, quality, format, mode, selectedIndices, prefetchedInfo }),
  });
}

export async function fetchDownloadHistoryItem(id) {
  const data = await authRequest(
    `/api/history?id=${encodeURIComponent(id)}&ts=${Date.now()}`,
    { method: "GET" }
  );
  return data.download || null;
}

export async function fetchDownloadHistory() {
  const authBaseUrl = await getAuthApiBaseUrl();
  const token = await getStoredToken();
  if (!authBaseUrl || !token) return [];
  const data = await authRequest(`/api/history?ts=${Date.now()}`, { method: "GET" });
  return data.downloads || [];
}

export async function stopDownloadById(id) {
  return authRequest("/api/history", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "stop", id }),
  });
}

export async function clearDownloadHistory(id = "") {
  const qs = id ? `?id=${encodeURIComponent(id)}` : "";
  return authRequest(`/api/history${qs}`, { method: "DELETE" });
}

export async function sendContactMessage(payload) {
  return authRequest("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function saveAndShareFile(publicUrl, fileName) {
  const absoluteUrl = await resolvePublicUrl(publicUrl);
  if (!absoluteUrl) {
    throw new Error("Download URL is missing.");
  }

  const token = await getStoredToken();
  const safeName = String(fileName || `vidsplit-${Date.now()}.mp4`).replace(/[^a-zA-Z0-9._-]/g, "_");
  const targetUri = `${FileSystem.documentDirectory}${safeName}`;
  const downloadRes = await FileSystem.downloadAsync(
    absoluteUrl.includes("?") ? `${absoluteUrl}&download=1` : `${absoluteUrl}?download=1`,
    targetUri,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
  );

  if (downloadRes.status < 200 || downloadRes.status >= 300) {
    throw new Error(`Could not download file (status ${downloadRes.status}).`);
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(downloadRes.uri);
  }

  return downloadRes.uri;
}
