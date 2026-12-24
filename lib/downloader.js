import fsSync from "node:fs";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

function resolvePcDownloadsDir() {
  const home = os.homedir();
  const standardDownloads = path.join(home, "Downloads");
  if (fsSync.existsSync(standardDownloads)) {
    return standardDownloads;
  }
  const oneDriveDownloads = path.join(home, "OneDrive", "Downloads");
  if (fsSync.existsSync(oneDriveDownloads)) {
    return oneDriveDownloads;
  }
  return standardDownloads;
}

export const LEGACY_DOWNLOADS_ROOT = path.join(process.cwd(), "public", "downloads");
export const DOWNLOADS_ROOT = process.env.VIDSPLIT_DOWNLOADS_DIR
  ? path.resolve(process.env.VIDSPLIT_DOWNLOADS_DIR)
  : path.join(resolvePcDownloadsDir(), "VidSplit Downloads");

const platformRules = {
  youtube: /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i,
  instagram: /^(https?:\/\/)?(www\.)?instagram\.com\/(reel|p|tv)\//i,
  facebook: /^(https?:\/\/)?(www\.)?(facebook\.com|fb\.watch)\//i,
};

const qualityFormats = {
  best: "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/bestvideo+bestaudio/best",
  "1080p":
    "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/bestvideo[height<=1080]+bestaudio/best[height<=1080]",
  "720p":
    "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/bestvideo[height<=720]+bestaudio/best[height<=720]",
  "480p":
    "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[height<=480][ext=mp4]/bestvideo[height<=480]+bestaudio/best[height<=480]",
};

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function assertPlatformUrl(platform, url) {
  if (!platformRules[platform]?.test(url)) {
    throw new Error(`Paste a valid ${platform} URL.`);
  }
}

export function normalizeInfo(rawInfo, platform, url) {
  const entries = Array.isArray(rawInfo?.entries) ? rawInfo.entries : null;
  const playlistItems = entries
    ? entries
        .map((entry, idx) => {
          if (!entry) return null;
          const id = entry.id || "";
          const entryThumb =
            entry.thumbnail ||
            entry.thumbnails?.[entry.thumbnails.length - 1]?.url ||
            entry.thumbnails?.[0]?.url ||
            (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "");
          return {
            index: idx + 1,
            id,
            title: entry.title || `Video ${idx + 1}`,
            url: entry.url?.startsWith("http")
              ? entry.url
              : id
                ? `https://www.youtube.com/watch?v=${id}`
                : "",
            duration: entry.duration || 0,
            thumbnail: entryThumb,
          };
        })
        .filter(Boolean)
    : [];
  const firstEntry = entries?.[0] || rawInfo;
  const topThumbnail =
    rawInfo?.thumbnail ||
    rawInfo?.thumbnails?.[rawInfo.thumbnails.length - 1]?.url ||
    firstEntry?.thumbnail ||
    playlistItems[0]?.thumbnail ||
    "";

  return {
    platform,
    url,
    isPlaylist: Boolean(entries),
    playlistCount: playlistItems.length || entries?.length || 0,
    playlistItems,
    title: rawInfo?.title || firstEntry?.title || "Untitled media",
    thumbnail: topThumbnail,
    duration: rawInfo?.duration || firstEntry?.duration || 0,
    qualities: ["best", "1080p", "720p", "480p"],
    formats: ["mp4", "mp3"],
  };
}

const AUDIO_EXTS = new Set([".mp3", ".m4a", ".opus", ".ogg", ".wav", ".aac"]);
const VIDEO_EXTS = new Set([".mp4", ".mkv", ".webm", ".mov", ".m4v"]);

function isTempYtDlpFile(name) {
  return /\.(part|ytdl|temp)$/i.test(name) || /\.f\d+\./i.test(name);
}

async function listDownloadedFiles(directory, publicPrefix, format) {
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
  const allowedExts = format === "mp3" ? AUDIO_EXTS : VIDEO_EXTS;
  const files = [];

  for (const entry of entries) {
    if (!entry.isFile() || isTempYtDlpFile(entry.name)) continue;
    const extension = path.extname(entry.name).toLowerCase();
    if (!allowedExts.has(extension)) continue;

    const filePath = path.join(directory, entry.name);
    const stat = await fs.stat(filePath);
    files.push({
      name: entry.name,
      filePath,
      downloadUrl: `${publicPrefix}/${encodeURIComponent(entry.name)}`,
      size: stat.size,
    });
  }

  return files.sort((a, b) => a.name.localeCompare(b.name));
}

async function resolveActualSingleOutput(directory, basePrefix, expectedPath, expectedFileName) {
  const expectedStat = await fs.stat(expectedPath).catch(() => null);
  if (expectedStat?.isFile() && expectedStat.size > 0) {
    return { outputFileName: expectedFileName, outputPath: expectedPath };
  }

  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
  const candidates = entries
    .filter((entry) => entry.isFile() && entry.name.startsWith(`${basePrefix}.`) && !isTempYtDlpFile(entry.name))
    .map((entry) => entry.name)
    .sort();

  for (const name of candidates) {
    const candidatePath = path.join(directory, name);
    const stat = await fs.stat(candidatePath).catch(() => null);
    if (stat?.isFile() && stat.size > 0) {
      return { outputFileName: name, outputPath: candidatePath };
    }
  }

  throw new Error("Download finished, but the output video file could not be found.");
}

async function loadYtDlp() {
  try {
    const mod = await Function("return import('yt-dlp-exec')")();
    return mod.default || mod;
  } catch {
    throw new Error("yt-dlp-exec is not installed. Run: npm install yt-dlp-exec fluent-ffmpeg ffmpeg-static");
  }
}

function getNodeJsRuntimeOption() {
  return process.execPath ? `node:${process.execPath}` : undefined;
}

function getUserCookiesFilePath(userId) {
  if (!userId) return undefined;
  const safeId = String(userId).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return undefined;
  return path.join(process.cwd(), ".data", `cookies-${safeId}.txt`);
}

function getOptionalCookiesPath(userId) {
  const userCookies = getUserCookiesFilePath(userId);
  if (userCookies && fsSync.existsSync(userCookies)) {
    return userCookies;
  }
  const raw = String(process.env.YTDLP_COOKIES_FILE || "").trim();
  if (!raw) return undefined;
  const resolved = path.resolve(raw);
  return fsSync.existsSync(resolved) ? resolved : undefined;
}

function formatYtDlpError(err) {
  const raw = String(err?.stderr || err?.message || "Media request failed.");
  const lower = raw.toLowerCase();

  if (
    lower.includes("age-restricted and requires authentication") ||
    lower.includes("requires authentication") ||
    lower.includes("login required") ||
    lower.includes("sign in to confirm")
  ) {
    return new Error(
      "This video is age-restricted or requires login on the source platform. Try a public video URL, or configure YTDLP_COOKIES_FILE in .env.local."
    );
  }

  const errorLineMatch = /ERROR:\s*(.+)/i.exec(raw);
  if (errorLineMatch?.[1]) {
    return new Error(errorLineMatch[1].replace(/\s+null\s*$/i, "").trim());
  }

  return err instanceof Error ? err : new Error(raw);
}

function isYoutubeRetryableError(err) {
  const msg = String(err?.message || "").toLowerCase();
  return (
    msg.includes("403") ||
    msg.includes("forbidden") ||
    msg.includes("page needs to be reloaded") ||
    msg.includes("requested format is not available")
  );
}

const globalState = globalThis;
if (!globalState.__vidsplitDownloadProgress) {
  globalState.__vidsplitDownloadProgress = new Map();
}
if (!globalState.__vidsplitDownloadAbortMap) {
  globalState.__vidsplitDownloadAbortMap = new Map();
}
const liveProgressMap = globalState.__vidsplitDownloadProgress;
const abortControllerMap = globalState.__vidsplitDownloadAbortMap;

export function setLiveDownloadProgress(id, patch) {
  if (!id) return;
  const key = String(id);
  const current = liveProgressMap.get(key) || {};
  liveProgressMap.set(key, { ...current, ...patch, updatedAt: Date.now() });
}

export function getLiveDownloadProgress(id) {
  return liveProgressMap.get(String(id)) || null;
}

export function clearLiveDownloadProgress(id) {
  liveProgressMap.delete(String(id));
}

export function registerDownloadController(id, controller) {
  if (!id || !controller) return;
  abortControllerMap.set(String(id), controller);
}

export function clearDownloadController(id) {
  if (!id) return;
  abortControllerMap.delete(String(id));
}

export function abortDownloadById(id) {
  if (!id) return false;
  const key = String(id);
  const controller = abortControllerMap.get(key);
  if (!controller) return false;
  controller.abort();
  setLiveDownloadProgress(key, {
    progressText: "Stopping download...",
  });
  return true;
}

function killProcessTree(proc) {
  try {
    proc.kill?.("SIGTERM");
  } catch {
    // Ignore kill errors
  }
  if (process.platform === "win32" && proc?.pid) {
    try {
      spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { windowsHide: true });
    } catch {
      // Ignore taskkill errors
    }
  }
}

function execYtDlpStreaming(ytdlp, url, flags, maxTimeoutMs, label, onLine, signal, inactivityTimeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error("Download stopped by user.");
      abortErr.isAborted = true;
      reject(abortErr);
      return;
    }

    const proc = ytdlp.exec(url, flags, { windowsHide: true });
    let stdoutBuf = "";
    let stderrBuf = "";
    let settled = false;
    let inactivityTimer;

    const cleanup = () => {
      clearTimeout(maxTimer);
      clearTimeout(inactivityTimer);
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const failTimeout = (msg) => {
      if (settled) return;
      settled = true;
      cleanup();
      killProcessTree(proc);
      reject(new Error(msg));
    };

    const resetInactivityTimer = () => {
      clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        failTimeout(`${label} stalled with no progress`);
      }, inactivityTimeoutMs);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      killProcessTree(proc);
      const abortErr = new Error("Download stopped by user.");
      abortErr.isAborted = true;
      reject(abortErr);
    };

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    const maxTimer = setTimeout(() => {
      failTimeout(`${label} exceeded maximum allowed duration`);
    }, maxTimeoutMs);
    resetInactivityTimer();

    const handleChunk = (chunk, isErr) => {
      resetInactivityTimer();
      const text = chunk.toString();
      if (isErr) stderrBuf = (stderrBuf + text).slice(-8000);
      else stdoutBuf = (stdoutBuf + text).slice(-8000);

      if (onLine) {
        const lines = text.split(/[\r\n]+/).filter(Boolean);
        for (const line of lines) {
          onLine(line);
        }
      }
    };

    proc.stdout?.on("data", (chunk) => handleChunk(chunk, false));
    proc.stderr?.on("data", (chunk) => handleChunk(chunk, true));

    proc.then(
      (res) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res?.stdout || stdoutBuf);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (!err.stderr && stderrBuf) err.stderr = stderrBuf;
        reject(err);
      }
    );
  });
}

async function runYtDlpWithYoutubeFallback(
  ytdlp,
  platform,
  url,
  options,
  timeoutMs,
  label,
  userId,
  onLine,
  signal
) {
  const cookiesFile = getOptionalCookiesPath(userId);
  const baseOptions = {
    ...options,
    jsRuntimes: options.jsRuntimes || getNodeJsRuntimeOption(),
    ...(cookiesFile ? { cookies: cookiesFile } : {}),
  };

  const runOnce = (opts) =>
    onLine
      ? execYtDlpStreaming(ytdlp, url, opts, timeoutMs, label, onLine, signal)
      : withTimeout(ytdlp(url, opts), timeoutMs, label);

  try {
    return await runOnce(baseOptions);
  } catch (err) {
    if (err?.isAborted || signal?.aborted) {
      const abortErr = new Error("Download stopped by user.");
      abortErr.isAborted = true;
      throw abortErr;
    }
    if (platform !== "youtube" || !isYoutubeRetryableError(err)) {
      throw formatYtDlpError(err);
    }

    try {
      return await runOnce({
        ...baseOptions,
        extractorArgs: "youtube:player_client=visionos,web_safari,ios,tv",
      });
    } catch (retryErr) {
      if (retryErr?.isAborted || signal?.aborted) {
        const abortErr = new Error("Download stopped by user.");
        abortErr.isAborted = true;
        throw abortErr;
      }
      throw formatYtDlpError(retryErr);
    }
  }
}

async function getFfmpegPath() {
  try {
    const mod = await Function("return import('ffmpeg-static')")();
    const bin = mod.default || mod;
    if (bin && fsSync.existsSync(bin)) return bin;
    return null;
  } catch {
    return null;
  }
}

export async function fetchMediaInfo(platform, url, userId, mode = "auto") {
  assertPlatformUrl(platform, url);
  if (platform === "youtube" && mode === "playlist" && !/[?&]list=/i.test(url)) {
    throw new Error("Paste a YouTube playlist URL (containing ?list= or &list=).");
  }
  const ytdlp = await loadYtDlp();
  const isPlaylistMode =
    platform === "youtube" &&
    (mode === "playlist" || (mode === "auto" && url.includes("list=")));
  const isSingleVideoMode = platform === "youtube" && mode === "video";

  const rawInfo = await runYtDlpWithYoutubeFallback(
    ytdlp,
    platform,
    url,
    {
      dumpSingleJson: true,
      noWarnings: true,
      noCheckCertificate: true,
      skipDownload: true,
      ...(isPlaylistMode ? { flatPlaylist: true, yesPlaylist: true } : {}),
      ...(isSingleVideoMode ? { noPlaylist: true } : {}),
    },
    30000,
    "Media info request",
    userId
  );

  const info = normalizeInfo(rawInfo, platform, url);
  if (isSingleVideoMode) {
    info.isPlaylist = false;
    info.playlistCount = 0;
    info.playlistItems = [];
  }
  return info;
}

export async function downloadMedia({
  platform,
  url,
  quality = "best",
  format = "mp4",
  userId,
  mode = "auto",
  selectedIndices,
  prefetchedInfo,
  onProgress,
  signal,
}) {
  assertPlatformUrl(platform, url);
  if (!["mp4", "mp3"].includes(format)) {
    throw new Error("Format must be mp4 or mp3.");
  }
  if (format === "mp4" && !qualityFormats[quality]) {
    throw new Error("Unsupported video quality.");
  }
  const ytdlp = await loadYtDlp();
  const ffmpegPath = await getFfmpegPath();
  const info =
    prefetchedInfo && prefetchedInfo.title
      ? prefetchedInfo
      : await fetchMediaInfo(platform, url, userId, mode);
  const id = randomUUID();
  const safeTitle = info.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "vidsplit-download";
  const downloadsDir = DOWNLOADS_ROOT;
  const isSingleVideoMode = platform === "youtube" && mode === "video";
  const isPlaylist = platform === "youtube" && !isSingleVideoMode && info.isPlaylist;
  const normalizedSelected =
    isPlaylist && Array.isArray(selectedIndices)
      ? [...new Set(selectedIndices.map(Number).filter((n) => Number.isInteger(n) && n >= 1))].sort(
          (a, b) => a - b
        )
      : [];

  const targetItems = isPlaylist
    ? (Array.isArray(info.playlistItems) && info.playlistItems.length > 0
        ? normalizedSelected.length > 0
          ? info.playlistItems.filter((item) => normalizedSelected.includes(item.index))
          : info.playlistItems
        : (normalizedSelected.length > 0
            ? normalizedSelected
            : Array.from({ length: Math.max(1, info.playlistCount || 1) }, (_, i) => i + 1)
          ).map((idx) => ({ index: idx, title: `Video #${idx}` })))
    : [{ index: 1, title: info.title || "Video" }];

  const itemStatuses = targetItems.map((item) => ({
    index: item.index,
    title: item.title || `Video #${item.index}`,
    status: "pending",
    progress: 0,
    downloadUrl: "",
    fileName: "",
    error: "",
  }));

  let activeItemPos = 0;
  if (itemStatuses[0]) {
    itemStatuses[0].status = "downloading";
  }

  const emitProgress = (overallPct, text) => {
    if (!onProgress) return;
    const currentItem = itemStatuses[activeItemPos] || itemStatuses[0];
    onProgress({
      progress: Math.min(99, Math.max(0, Math.round(overallPct))),
      progressText: text,
      currentVideoTitle: currentItem?.title || info.title,
      totalItems: itemStatuses.length,
      itemStatuses: itemStatuses.map((item) => ({ ...item })),
    });
  };

  emitProgress(5, `Preparing ${itemStatuses.length} item(s)...`);

  const playlistDirName = `${safeTitle}-${id}`;
  const playlistDir = path.join(downloadsDir, playlistDirName);
  const outputFileName = `${safeTitle}-${id}.${format}`;
  const outputPath = isPlaylist
    ? path.join(playlistDir, `%(playlist_index)03d-%(title).80s-${id}.%(ext)s`)
    : path.join(downloadsDir, outputFileName);

  await fs.mkdir(isPlaylist ? playlistDir : downloadsDir, { recursive: true });

  const options = {
    output: outputPath,
    noWarnings: true,
    noCheckCertificate: true,
    restrictFilenames: true,
    newline: true,
    ffmpegLocation: ffmpegPath || undefined,
    ignoreErrors: isPlaylist || undefined,
    ...(isPlaylist ? { yesPlaylist: true } : {}),
    ...(isPlaylist && normalizedSelected.length > 0 ? { playlistItems: normalizedSelected.join(",") } : {}),
    ...(isSingleVideoMode ? { noPlaylist: true } : {}),
  };

  if (format === "mp3") {
    options.extractAudio = true;
    options.audioFormat = "mp3";
    options.audioQuality = "0";
  } else {
    options.format = qualityFormats[quality] || qualityFormats.best;
    options.mergeOutputFormat = "mp4";
  }

  const handleLine = (line) => {
    const itemMatch = /\[download\]\s+Downloading item\s+(\d+)\s+of\s+(\d+)/i.exec(line);
    if (itemMatch) {
      const pos = Math.max(0, Number(itemMatch[1]) - 1);
      if (pos > activeItemPos && itemStatuses[activeItemPos]?.status === "downloading") {
        itemStatuses[activeItemPos].status = "downloaded";
        itemStatuses[activeItemPos].progress = 100;
      }
      activeItemPos = Math.min(pos, Math.max(0, itemStatuses.length - 1));
      if (itemStatuses[activeItemPos]) {
        itemStatuses[activeItemPos].status = "downloading";
      }
      const overall = (activeItemPos / Math.max(1, itemStatuses.length)) * 100;
      emitProgress(
        overall,
        `Downloading ${activeItemPos + 1} of ${itemStatuses.length}: ${itemStatuses[activeItemPos]?.title || ""}`
      );
      return;
    }

    const pctMatch = /\[download\]\s+(\d+(?:\.\d+)?)%/i.exec(line);
    if (pctMatch) {
      const itemPct = Math.min(100, Math.max(0, Number(pctMatch[1])));
      if (itemStatuses[activeItemPos]) {
        itemStatuses[activeItemPos].status = "downloading";
        itemStatuses[activeItemPos].progress = Math.round(itemPct);
      }
      const overall = ((activeItemPos + itemPct / 100) / Math.max(1, itemStatuses.length)) * 96;
      emitProgress(
        overall,
        itemStatuses.length > 1
          ? `Downloading (${activeItemPos + 1}/${itemStatuses.length}) ${Math.round(itemPct)}%`
          : `Downloading ${Math.round(itemPct)}%`
      );
      return;
    }

    if (/\[Merger\]/i.test(line) || /\[ExtractAudio\]/i.test(line)) {
      if (itemStatuses[activeItemPos]) {
        itemStatuses[activeItemPos].progress = 98;
      }
      const overall = ((activeItemPos + 0.98) / Math.max(1, itemStatuses.length)) * 98;
      emitProgress(overall, format === "mp3" ? "Converting audio to MP3..." : "Merging video & audio...");
      return;
    }

    const errMatch = /ERROR:\s*(.+)/i.exec(line);
    if (errMatch?.[1] && itemStatuses[activeItemPos]) {
      itemStatuses[activeItemPos].status = "failed";
      itemStatuses[activeItemPos].error = errMatch[1].trim().slice(0, 180);
    }
  };

  try {
    await runYtDlpWithYoutubeFallback(
      ytdlp,
      platform,
      url,
      options,
      isPlaylist ? 7200000 : 1800000,
      isPlaylist ? "Playlist download request" : "Download request",
      userId,
      handleLine,
      signal
    );
  } catch (err) {
    if (isPlaylist) {
      const partialFiles = await listDownloadedFiles(
        playlistDir,
        `/downloads/${playlistDirName}`,
        format
      ).catch(() => []);
      const partialByIdx = new Map();
      partialFiles.forEach((file) => {
        const idxMatch = /^(\d+)-/.exec(file.name);
        if (idxMatch) partialByIdx.set(Number(idxMatch[1]), file);
      });
      for (const item of itemStatuses) {
        const matched = partialByIdx.get(item.index);
        if (matched) {
          item.status = "downloaded";
          item.progress = 100;
          item.fileName = matched.name;
          item.downloadUrl = matched.downloadUrl;
          item.error = "";
        } else if (item.status === "pending" || item.status === "downloading") {
          item.status = "failed";
          item.error = err?.isAborted ? "Stopped" : item.error || "Not downloaded";
        }
      }
      err.files = partialFiles;
      err.completedItems = partialFiles.length;
    } else {
      if (itemStatuses[activeItemPos] && itemStatuses[activeItemPos].status !== "downloaded") {
        itemStatuses[activeItemPos].status = "failed";
        itemStatuses[activeItemPos].error = err.message || "Download failed";
      }
      for (const item of itemStatuses) {
        if (item.status === "pending" || item.status === "downloading") {
          item.status = "failed";
          item.error = item.error || "Not downloaded";
        }
      }
    }
    err.itemStatuses = itemStatuses;
    err.totalItems = itemStatuses.length;
    err.info = info;
    throw err;
  }

  if (isPlaylist) {
    const files = await listDownloadedFiles(playlistDir, `/downloads/${playlistDirName}`, format);

    const fileByPlaylistIndex = new Map();
    files.forEach((file, fileIdx) => {
      const idxMatch = /^(\d+)-/.exec(file.name);
      const parsedIdx = idxMatch ? Number(idxMatch[1]) : null;
      if (parsedIdx) {
        fileByPlaylistIndex.set(parsedIdx, { file, fileIdx });
      }
    });

    const finalStatuses = itemStatuses.map((item, pos) => {
      const matched = fileByPlaylistIndex.get(item.index) || (files[pos] && files.length === itemStatuses.length ? { file: files[pos], fileIdx: pos } : null);
      if (matched) {
        return {
          ...item,
          status: "downloaded",
          progress: 100,
          fileName: matched.file.name,
          downloadUrl: matched.file.downloadUrl,
          error: "",
        };
      }
      return {
        ...item,
        status: "failed",
        progress: 0,
        error: item.error || "Not downloaded",
      };
    });

    if (files.length === 0) {
      const err = new Error(
        "No playlist items could be downloaded. Some videos may be unavailable in your country or removed by YouTube."
      );
      err.itemStatuses = finalStatuses;
      err.totalItems = finalStatuses.length;
      err.info = info;
      throw err;
    }

    const expectedCount =
      normalizedSelected.length > 0 ? normalizedSelected.length : info.playlistCount;

    return {
      ...info,
      quality,
      format,
      outputFileName: files[0].name,
      outputPath: files[0].filePath,
      downloadUrl: files[0].downloadUrl,
      files,
      totalItems: finalStatuses.length,
      itemStatuses: finalStatuses,
      completedItems: files.length,
      skippedItems: Math.max(0, expectedCount - files.length),
    };
  }

  const resolved = await resolveActualSingleOutput(
    downloadsDir,
    `${safeTitle}-${id}`,
    outputPath,
    outputFileName
  );

  const singleStatuses = [
    {
      index: 1,
      title: info.title || resolved.outputFileName,
      status: "downloaded",
      progress: 100,
      fileName: resolved.outputFileName,
      downloadUrl: `/downloads/${encodeURIComponent(resolved.outputFileName)}`,
      error: "",
    },
  ];

  return {
    ...info,
    quality,
    format,
    outputFileName: resolved.outputFileName,
    outputPath: resolved.outputPath,
    downloadUrl: `/downloads/${encodeURIComponent(resolved.outputFileName)}`,
    totalItems: 1,
    itemStatuses: singleStatuses,
    completedItems: 1,
    skippedItems: 0,
  };
}
