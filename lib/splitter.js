import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import busboy from "busboy";

function resolveDownloadsDir() {
  const home = os.homedir();
  const standardDownloads = path.join(home, "Downloads");
  if (fs.existsSync(standardDownloads)) {
    return standardDownloads;
  }
  const oneDriveDownloads = path.join(home, "OneDrive", "Downloads");
  if (fs.existsSync(oneDriveDownloads)) {
    return oneDriveDownloads;
  }
  return standardDownloads;
}

export const LEGACY_UPLOAD_ROOT = path.join(process.cwd(), "upload");
export const UPLOAD_ROOT = process.env.VIDSPLIT_REELS_DIR
  ? path.resolve(process.env.VIDSPLIT_REELS_DIR)
  : path.join(resolveDownloadsDir(), "VidSplit Reels");
const SOURCES_DIR = path.join(os.tmpdir(), "vidsplit-sources");

export const UPLOAD_CHUNK_SIZE = 3 * 1024 * 1024; // 3 MB chunks stay safely under proxy/runtime limits
const UPLOAD_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

const globalState = globalThis;
if (!globalState.__vidsplitSplitTasks) {
  globalState.__vidsplitSplitTasks = new Map();
}
if (!globalState.__vidsplitUploadSessions) {
  globalState.__vidsplitUploadSessions = new Map();
}

const tasks = globalState.__vidsplitSplitTasks;
const uploadSessions = globalState.__vidsplitUploadSessions;

function sanitizeName(value, fallback = "reels") {
  const cleaned = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return cleaned || fallback;
}

async function resolveFfmpegPath() {
  try {
    const mod = await Function("return import('ffmpeg-static')")();
    const bin = mod.default || mod;
    if (bin && fs.existsSync(bin)) return bin;
  } catch {
    // Fall back to system ffmpeg if ffmpeg-static cannot be resolved.
  }
  return "ffmpeg";
}

async function resolveYtDlp() {
  try {
    const mod = await Function("return import('yt-dlp-exec')")();
    return mod.default || mod;
  } catch {
    throw new Error("yt-dlp-exec is not installed. Run: npm install yt-dlp-exec");
  }
}

function parseDurationSeconds(stderrText) {
  const match = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderrText || "");
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function parseTimestampSeconds(line) {
  const match = /time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(line || "");
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export async function probeVideoDuration(ffmpegBin, filePath) {
  return new Promise((resolve) => {
    const proc = spawn(ffmpegBin, ["-hide_banner", "-i", filePath], { windowsHide: true });
    let stderr = "";
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    proc.on("close", () => resolve(parseDurationSeconds(stderr)));
    proc.on("error", () => resolve(0));
  });
}

function runFfmpegSegment({
  ffmpegBin,
  inputPath,
  outputPattern,
  chunkDuration,
  durationSeconds,
  mode = "copy",
  onProgress,
}) {
  return new Promise((resolve, reject) => {
    let codecArgs;
    if (mode === "copy") {
      codecArgs = ["-c", "copy"];
    } else if (mode === "copy-video") {
      codecArgs = ["-c:v", "copy", "-c:a", "aac", "-b:a", "128k"];
    } else {
      codecArgs = [
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "23",
        "-threads",
        "0",
        "-sc_threshold",
        "0",
        "-force_key_frames",
        `expr:gte(t,n_forced*${chunkDuration})`,
        "-c:a",
        "aac",
        "-b:a",
        "128k",
      ];
    }

    const args = [
      "-y",
      "-nostdin",
      "-hide_banner",
      "-i",
      inputPath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      ...codecArgs,
      "-f",
      "segment",
      "-segment_time",
      String(chunkDuration),
      "-segment_start_number",
      "1",
      "-reset_timestamps",
      "1",
      "-avoid_negative_ts",
      "make_zero",
      outputPattern,
    ];

    const proc = spawn(ffmpegBin, args, { windowsHide: true });
    let stderrTail = "";

    proc.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-4000);
      if (durationSeconds > 0 && onProgress) {
        const currentSeconds = parseTimestampSeconds(text);
        if (currentSeconds !== null) {
          const pct = Math.min(95, Math.max(15, Math.round((currentSeconds / durationSeconds) * 85) + 10));
          onProgress(pct);
        }
      }
    });

    proc.on("error", (err) => reject(err));
    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderrTail.trim().slice(-300)}`));
      }
    });
  });
}

async function normalizeSequenceFilenames(folderPath, safeTitle) {
  const entries = await fsp.readdir(folderPath, { withFileTypes: true });
  const mp4Files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".mp4"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (mp4Files.length === 0) return;
  const padWidth = Math.max(3, String(mp4Files.length).length);
  const needsRename = mp4Files.some((name, idx) => {
    const expected = `${String(idx + 1).padStart(padWidth, "0")}-${safeTitle}.mp4`;
    return name !== expected;
  });

  if (!needsRename) return;

  const tempNames = [];
  for (let i = 0; i < mp4Files.length; i++) {
    const tmpName = `__seq_tmp_${i}_${mp4Files[i]}`;
    await fsp.rename(path.join(folderPath, mp4Files[i]), path.join(folderPath, tmpName));
    tempNames.push(tmpName);
  }
  for (let i = 0; i < tempNames.length; i++) {
    const finalName = `${String(i + 1).padStart(padWidth, "0")}-${safeTitle}.mp4`;
    await fsp.rename(path.join(folderPath, tempNames[i]), path.join(folderPath, finalName));
  }
}

async function listSequenceClips(folderName, folderPath, fallbackDuration, { excludeLatest = false } = {}) {
  const entries = await fsp.readdir(folderPath, { withFileTypes: true }).catch(() => []);
  const mp4Files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".mp4"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const targetFiles = excludeLatest ? mp4Files.slice(0, -1) : mp4Files;
  const clips = await Promise.all(
    targetFiles.map(async (name, i) => {
      const filePath = path.join(folderPath, name);
      const stat = await fsp.stat(filePath).catch(() => null);
      if (!stat || (excludeLatest && stat.size <= 0)) return null;
      return {
        sequence: i + 1,
        name,
        filePath,
        publicUrl: `/api/splitter/file/${encodeURIComponent(folderName)}/${encodeURIComponent(name)}`,
        duration: fallbackDuration,
        sizeBytes: stat.size,
      };
    })
  );

  return clips.filter(Boolean);
}

export function getSplitTask(taskId) {
  return tasks.get(taskId) || null;
}

export async function saveUploadedFileToUploadDir(file, baseTitle) {
  await fsp.mkdir(SOURCES_DIR, { recursive: true });
  const ext = path.extname(file.name || ".mp4") || ".mp4";
  const safeBase = sanitizeName(baseTitle || path.basename(file.name || "video", ext), "video");
  const sourceFileName = `${Date.now()}-${randomUUID().slice(0, 8)}-${safeBase}${ext}`;
  const sourcePath = path.join(SOURCES_DIR, sourceFileName);

  const webStream = file.stream();
  await pipeline(Readable.fromWeb(webStream), fs.createWriteStream(sourcePath, { highWaterMark: 4 * 1024 * 1024 }));
  return { sourcePath, originalName: file.name || sourceFileName };
}

/**
 * Stream a multipart/form-data upload directly to disk with busboy so large
 * videos do not trigger Undici/Next.js in-memory FormData parsing failures.
 */
export async function parseMultipartUpload(request) {
  if (request.signal?.aborted) {
    const err = new Error("Upload was cancelled.");
    err.status = 499;
    throw err;
  }
  if (!request.body) {
    const err = new Error("Upload request body is missing.");
    err.status = 400;
    throw err;
  }

  await fsp.mkdir(SOURCES_DIR, { recursive: true });

  const headers = Object.fromEntries(request.headers.entries());
  let bb;
  try {
    bb = busboy({
      headers,
      limits: {
        files: 5,
        fields: 20,
      },
    });
  } catch (err) {
    err.status = 400;
    throw err;
  }

  const nodeStream = Readable.fromWeb(request.body);
  const fields = {};
  let uploadedFile = null;
  let fileWritePromise = null;

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanupPartialFile = async () => {
      if (uploadedFile?.sourcePath) {
        await fsp.rm(uploadedFile.sourcePath, { force: true }).catch(() => {});
      }
    };

    const fail = async (err, status = 400) => {
      if (settled) return;
      settled = true;
      if (request.signal) {
        request.signal.removeEventListener("abort", onAbort);
      }
      nodeStream.unpipe(bb);
      nodeStream.destroy();
      bb.destroy();
      await cleanupPartialFile();
      const normalized = err instanceof Error ? err : new Error(String(err || "Invalid multipart upload."));
      if (!normalized.status) normalized.status = status;
      reject(normalized);
    };

    const onAbort = () => {
      fail(new Error("Upload was cancelled."), 499);
    };

    bb.on("error", (err) => {
      fail(err, 400);
    });

    nodeStream.on("error", (err) => {
      fail(err, 400);
    });

    if (request.signal) {
      request.signal.addEventListener("abort", onAbort, { once: true });
    }

    bb.on("field", (name, value) => {
      fields[name] = value;
    });

    bb.on("file", (fieldName, fileStream, info) => {
      if (fieldName !== "video" || uploadedFile) {
        fileStream.resume();
        return;
      }

      const originalName = path.basename(info?.filename || "video.mp4") || "video.mp4";
      const ext = path.extname(originalName) || ".mp4";
      const safeBase = sanitizeName(path.basename(originalName, ext), "video");
      const sourceFileName = `${Date.now()}-${randomUUID().slice(0, 8)}-${safeBase}${ext}`;
      const sourcePath = path.join(SOURCES_DIR, sourceFileName);

      uploadedFile = { sourcePath, originalName };
      const writeStream = fs.createWriteStream(sourcePath, { highWaterMark: 4 * 1024 * 1024 });
      fileWritePromise = pipeline(fileStream, writeStream);
      fileWritePromise.catch((err) => {
        fail(err, 500);
      });
    });

    bb.on("finish", async () => {
      if (settled) return;
      try {
        if (fileWritePromise) {
          await fileWritePromise;
        }
        if (uploadedFile) {
          const stat = await fsp.stat(uploadedFile.sourcePath).catch(() => null);
          if (!stat || stat.size === 0) {
            await fail(new Error("Uploaded video file is empty."), 400);
            return;
          }
        }
        settled = true;
        if (request.signal) {
          request.signal.removeEventListener("abort", onAbort);
        }
        resolve({ fields, file: uploadedFile });
      } catch (err) {
        await fail(err, 500);
      }
    });

    nodeStream.pipe(bb);
  });
}

function makeHttpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function cleanupExpiredUploadSessions() {
  const now = Date.now();
  const expired = [];
  for (const [id, session] of uploadSessions.entries()) {
    if (now - session.updatedAt > UPLOAD_SESSION_TTL_MS) {
      expired.push({ id, sourcePath: session.sourcePath });
    }
  }
  await Promise.all(
    expired.map(async ({ id, sourcePath }) => {
      uploadSessions.delete(id);
      if (sourcePath) {
        await fsp.rm(sourcePath, { force: true }).catch(() => {});
      }
    })
  );
}

/**
 * Initialize a chunked video upload session on disk.
 */
export async function createUploadSession({ fileName, fileSize, title, chunkDuration }) {
  await cleanupExpiredUploadSessions();

  const parsedSize = Number(fileSize);
  const parsedDuration = Number(chunkDuration || 30);
  if (!Number.isFinite(parsedSize) || parsedSize <= 0) {
    throw makeHttpError("Selected video file is empty or has an invalid size.", 400);
  }
  if (!Number.isFinite(parsedDuration) || parsedDuration < 1) {
    throw makeHttpError("Clip duration must be at least 1 second.", 400);
  }

  await fsp.mkdir(SOURCES_DIR, { recursive: true });
  const originalName = path.basename(String(fileName || "video.mp4")) || "video.mp4";
  const ext = path.extname(originalName) || ".mp4";
  const safeBase = sanitizeName(path.basename(originalName, ext), "video");
  const uploadId = randomUUID();
  const sourceFileName = `${Date.now()}-${uploadId.slice(0, 8)}-${safeBase}${ext}`;
  const sourcePath = path.join(SOURCES_DIR, sourceFileName);

  await fsp.writeFile(sourcePath, Buffer.alloc(0));

  uploadSessions.set(uploadId, {
    uploadId,
    sourcePath,
    originalName,
    fileSize: parsedSize,
    receivedBytes: 0,
    title: String(title || "").trim() || originalName.replace(/\.[^.]+$/, ""),
    chunkDuration: parsedDuration,
    updatedAt: Date.now(),
  });

  return {
    uploadId,
    chunkSize: UPLOAD_CHUNK_SIZE,
  };
}

/**
 * Write a binary chunk at the given byte offset (idempotent on retries).
 */
export async function writeUploadChunk({ uploadId, offset, buffer }) {
  const session = uploadSessions.get(uploadId);
  if (!session) {
    throw makeHttpError("Upload session expired or not found. Please retry the upload.", 404);
  }

  const parsedOffset = Number(offset);
  if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
    throw makeHttpError("Invalid upload chunk offset.", 400);
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw makeHttpError("Upload chunk is empty.", 400);
  }
  if (parsedOffset > session.receivedBytes) {
    throw makeHttpError("Upload chunk arrived out of sequence.", 409);
  }
  if (parsedOffset + buffer.length > session.fileSize) {
    throw makeHttpError("Uploaded chunk exceeds declared file size.", 400);
  }

  const handle = await fsp.open(session.sourcePath, "r+");
  try {
    await handle.write(buffer, 0, buffer.length, parsedOffset);
  } finally {
    await handle.close();
  }

  session.receivedBytes = Math.max(session.receivedBytes, parsedOffset + buffer.length);
  session.updatedAt = Date.now();

  return {
    receivedBytes: session.receivedBytes,
    fileSize: session.fileSize,
  };
}

/**
 * Verify a completed chunked upload and start the background ffmpeg split task.
 */
export async function completeUploadSession(uploadId) {
  const session = uploadSessions.get(uploadId);
  if (!session) {
    throw makeHttpError("Upload session expired or not found. Please retry the upload.", 404);
  }

  uploadSessions.delete(uploadId);

  const stat = await fsp.stat(session.sourcePath).catch(() => null);
  if (!stat || stat.size !== session.fileSize) {
    await fsp.rm(session.sourcePath, { force: true }).catch(() => {});
    throw makeHttpError("Uploaded video is incomplete. Please try again.", 400);
  }

  return startSplitTask({
    mode: "upload",
    title: session.title,
    sourcePath: session.sourcePath,
    chunkDuration: session.chunkDuration,
    cleanupSource: true,
  });
}

/**
 * Remove an aborted or failed upload session and its temporary source file.
 */
export async function abortUploadSession(uploadId) {
  const session = uploadSessions.get(uploadId);
  if (!session) return false;
  uploadSessions.delete(uploadId);
  await fsp.rm(session.sourcePath, { force: true }).catch(() => {});
  return true;
}

export async function listUploadFolders() {
  await fsp.mkdir(UPLOAD_ROOT, { recursive: true });
  const entries = await fsp.readdir(UPLOAD_ROOT, { withFileTypes: true });
  const folders = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const folderPath = path.join(UPLOAD_ROOT, entry.name);
    const clips = await listSequenceClips(entry.name, folderPath, 0);
    if (clips.length === 0) continue;
    const stat = await fsp.stat(folderPath);
    folders.push({
      folderName: entry.name,
      outputDir: folderPath,
      createdAt: stat.birthtime.toISOString(),
      clips,
    });
  }

  return folders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function getNextFolderSequenceSync() {
  try {
    const entries = fs.readdirSync(UPLOAD_ROOT, { withFileTypes: true });
    let maxSeq = 0;
    let dirCount = 0;
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
      dirCount += 1;
      const match = /^(\d+)[_-]/.exec(entry.name);
      if (match) {
        const num = Number(match[1]);
        if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
      }
    }
    return Math.max(maxSeq, dirCount) + 1;
  } catch {
    return 1;
  }
}

export function startSplitTask({ mode, title, sourcePath, youtubeUrl, chunkDuration, cleanupSource = false }) {
  const taskId = randomUUID();
  const shortId = taskId.slice(0, 8);
  const safeTitle = sanitizeName(title || (sourcePath ? path.basename(sourcePath, path.extname(sourcePath)) : "reel"), "reel");
  const stamp = new Date().toISOString().slice(0, 10);
  const folderSeq = String(getNextFolderSequenceSync()).padStart(3, "0");
  const folderName = `${folderSeq}_${stamp}_${safeTitle}_${shortId}`;
  const outputDir = path.join(UPLOAD_ROOT, folderName);

  const task = {
    taskId,
    status: "queued",
    progress: 5,
    message: "Queued for sequence reel splitting",
    mode,
    title: title || safeTitle,
    chunkDuration,
    folderName,
    outputDir,
    clips: [],
    error: "",
  };

  tasks.set(taskId, task);

  (async () => {
    let workingSource = sourcePath;
    let shouldDeleteSource = cleanupSource;

    try {
      await fsp.mkdir(outputDir, { recursive: true });
      const ffmpegBin = await resolveFfmpegPath();

      if (mode === "youtube") {
        task.status = "processing";
        task.progress = 8;
        task.message = "Downloading YouTube video...";
        await fsp.mkdir(SOURCES_DIR, { recursive: true });
        const ytdlp = await resolveYtDlp();
        const dlPath = path.join(SOURCES_DIR, `${shortId}-${safeTitle}.mp4`);
        const ytOptions = {
          output: dlPath,
          format: "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/bestvideo+bestaudio/best",
          mergeOutputFormat: "mp4",
          noWarnings: true,
          noCheckCertificate: true,
          jsRuntimes: process.execPath ? `node:${process.execPath}` : undefined,
          ffmpegLocation: ffmpegBin === "ffmpeg" ? undefined : ffmpegBin,
        };
        try {
          await ytdlp(youtubeUrl, ytOptions);
        } catch (ytErr) {
          const msg = String(ytErr?.message || "").toLowerCase();
          if (msg.includes("403") || msg.includes("forbidden") || msg.includes("reloaded")) {
            await ytdlp(youtubeUrl, {
              ...ytOptions,
              extractorArgs: "youtube:player_client=visionos,web_safari,ios,tv",
            });
          } else {
            throw ytErr;
          }
        }
        workingSource = dlPath;
        shouldDeleteSource = true;
      }

      if (!workingSource || !fs.existsSync(workingSource)) {
        throw new Error("Source video file was not found.");
      }

      task.status = "processing";
      task.progress = 12;
      task.message = "Inspecting video duration...";

      const durationSeconds = await probeVideoDuration(ffmpegBin, workingSource);
      const ext = path.extname(workingSource).toLowerCase();
      const canTryFullCopy = [".mp4", ".mov", ".m4v", ".mkv", ".ts", ".mts", ".m2ts"].includes(ext);
      const canTryVideoCopy = canTryFullCopy || [".webm", ".flv"].includes(ext);
      const estimatedCount = Math.max(1, Math.ceil((durationSeconds || 0) / Math.max(1, chunkDuration)));
      const padWidth = Math.max(3, String(estimatedCount).length);
      const outputPattern = path.join(outputDir, `%0${padWidth}d-${safeTitle}.mp4`);
      const minAcceptableClips =
        durationSeconds > chunkDuration * 1.5
          ? Math.max(2, Math.floor(durationSeconds / (chunkDuration * 1.6)))
          : 1;

      const syncLiveClips = async () => {
        const liveClips = await listSequenceClips(folderName, outputDir, chunkDuration, {
          excludeLatest: true,
        });
        if (liveClips.length > task.clips.length) {
          task.clips = liveClips;
        }
      };

      const runSegmentWithLiveSync = async (segmentMode, onProgress) => {
        let scanning = false;
        const timer = setInterval(() => {
          if (scanning) return;
          scanning = true;
          syncLiveClips()
            .catch(() => {})
            .finally(() => {
              scanning = false;
            });
        }, 900);

        try {
          await runFfmpegSegment({
            ffmpegBin,
            inputPath: workingSource,
            outputPattern,
            chunkDuration,
            durationSeconds,
            mode: segmentMode,
            onProgress,
          });
        } finally {
          clearInterval(timer);
        }
      };

      const tryFastMode = async (segmentMode, label) => {
        task.message = label;
        try {
          await runSegmentWithLiveSync(segmentMode, (pct) => {
            task.progress = pct;
            task.message = `${label} (${pct}%)...`;
          });
          const generatedClips = await listSequenceClips(folderName, outputDir, chunkDuration);
          if (generatedClips.length >= minAcceptableClips && generatedClips.every((c) => c.sizeBytes > 0)) {
            return true;
          }
        } catch {
          // Clean partial clips before trying next faster/compatible fallback.
        }
        task.clips = [];
        const leftovers = await fsp.readdir(outputDir).catch(() => []);
        await Promise.all(
          leftovers.map((name) => fsp.rm(path.join(outputDir, name), { force: true }))
        );
        return false;
      };

      let splitSucceeded = false;
      if (canTryFullCopy) {
        splitSucceeded = await tryFastMode(
          "copy",
          `Fast-splitting into ${chunkDuration}s reels (stream copy)...`
        );
      }

      if (!splitSucceeded && canTryVideoCopy) {
        splitSucceeded = await tryFastMode(
          "copy-video",
          `Fast-splitting into ${chunkDuration}s reels (video copy)...`
        );
      }

      if (!splitSucceeded) {
        task.message = "Re-encoding and splitting sequence reels (ultrafast)...";
        await runSegmentWithLiveSync("reencode", (pct) => {
          task.progress = pct;
          task.message = `Splitting sequence reels (${pct}%)...`;
        });
      }

      await normalizeSequenceFilenames(outputDir, safeTitle);
      const clips = await listSequenceClips(folderName, outputDir, chunkDuration);
      if (clips.length === 0) {
        throw new Error("No reels were generated from this video.");
      }

      task.clips = clips;
      task.progress = 100;
      task.status = "done";
      task.message = `Created ${clips.length} sequence reel(s) in ${outputDir}`;
    } catch (err) {
      task.status = "error";
      task.error = err.message || "Video splitting failed.";
      task.message = task.error;
    } finally {
      if (shouldDeleteSource && workingSource) {
        await fsp.rm(workingSource, { force: true }).catch(() => {});
      }
    }
  })();

  return task;
}
