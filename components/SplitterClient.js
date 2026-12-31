"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import SequenceReelCard, { sortClipsInSequence } from "./SequenceReelCard";
import { trackVideoSplit, trackVideoUpload } from "../lib/analytics";

const modes = [
  { id: "upload", label: "Upload", hint: "Drag a video file" },
  { id: "local", label: "Local path", hint: "Paste full path" },
  { id: "youtube", label: "YouTube", hint: "Paste video URL" },
];

export default function SplitterClient() {
  const [mode, setMode] = useState("upload");
  const [user, setUser] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [title, setTitle] = useState("");
  const [hasCustomTitle, setHasCustomTitle] = useState(false);
  const [sourceValue, setSourceValue] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [videoLengthMinutes, setVideoLengthMinutes] = useState(10);
  const [chunkDuration, setChunkDuration] = useState(30);
  const [jobs, setJobs] = useState([]);
  const [liveTask, setLiveTask] = useState(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("Waiting for source");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);
  const historyScrollRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const estimatedClips = useMemo(() => {
    const totalSeconds = Number(videoLengthMinutes || 0) * 60;
    return chunkDuration > 0 ? Math.max(1, Math.ceil(totalSeconds / chunkDuration)) : 0;
  }, [videoLengthMinutes, chunkDuration]);

  const fetchUser = async () => {
    try {
      const res = await fetch("/api/auth/me", {
        cache: "no-store",
        credentials: "include",
      });

      if (!res.ok) {
        setUser(null);
        return;
      }

      const data = await res.json();
      setUser(data.user || null);
      if (data.user?.settings?.defaultClipDuration) {
        setChunkDuration(data.user.settings.defaultClipDuration);
      }
    } finally {
      setAuthLoaded(true);
    }
  };

  const scrollHistoryToTop = () => {
    historyScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const fetchJobs = async (ensureJob = null) => {
    const res = await fetch(`/api/video-jobs?ts=${Date.now()}`, {
      cache: "no-store",
      credentials: "include",
    });
    if (!res.ok) {
      setJobs([]);
      return;
    }

    const data = await res.json();
    const fetched = Array.isArray(data.jobs) ? data.jobs : [];
    if (ensureJob && !fetched.some((item) => String(item._id) === String(ensureJob._id))) {
      setJobs([ensureJob, ...fetched]);
    } else {
      setJobs(fetched);
    }
  };

  const clearHistory = async () => {
    if (!user || jobs.length === 0 || isClearingHistory) return;
    if (typeof window !== "undefined" && !window.confirm("Clear all split video history?")) {
      return;
    }

    setError("");
    setStatus("");
    setIsClearingHistory(true);

    try {
      const res = await fetch("/api/video-jobs", {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Could not clear split video history.");
        return;
      }

      setJobs([]);
      setLiveTask(null);
      setStatus("Split video history cleared.");
    } catch {
      setError("Could not clear split video history.");
    } finally {
      setIsClearingHistory(false);
    }
  };

  useEffect(() => {
    fetchUser();
    fetchJobs();
  }, []);

  useEffect(() => {
    setError("");
    setStatus("");
    setProgress(0);
    setProgressText("Waiting for source");
    if (mode !== "upload") {
      setSelectedFile(null);
    }
    if (mode === "youtube") setSourceValue("");
  }, [mode]);

  const handleFile = (file) => {
    if (!file) return;
    const isVideoMime = Boolean(file.type && file.type.startsWith("video/"));
    const isVideoExt = /\.(mp4|mov|m4v|webm|mkv|avi|wmv|flv|mpeg|mpg|3gp)$/i.test(file.name || "");
    if (!isVideoMime && !isVideoExt) {
      setError("Please select a valid video file.");
      return;
    }
    if (!file.size || file.size <= 0) {
      setError("The selected video file is empty.");
      return;
    }

    setSelectedFile(file);
    setSourceValue(file.name);
    if (!hasCustomTitle) {
      setTitle(file.name.replace(/\.[^.]+$/, ""));
    }
    setError("");

    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(video.src);
      const minutes = Math.max(1, Math.ceil(video.duration / 60));
      setVideoLengthMinutes(minutes);
    };
    video.onerror = () => {
      URL.revokeObjectURL(video.src);
    };
    video.src = URL.createObjectURL(file);
  };

  const waitForTask = async (taskId) => {
    let transientFailures = 0;
    while (mountedRef.current) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (!mountedRef.current) return null;
      let res;
      let data = {};
      try {
        res = await fetch(`/api/splitter?taskId=${encodeURIComponent(taskId)}`, {
          cache: "no-store",
          credentials: "include",
        });
        data = await res.json().catch(() => ({}));
      } catch {
        transientFailures += 1;
        if (transientFailures > 3) {
          throw new Error("Lost connection while checking split progress.");
        }
        continue;
      }

      if (!res.ok) {
        if (res.status >= 500 && transientFailures < 3) {
          transientFailures += 1;
          continue;
        }
        throw new Error(data.message || "Could not check split progress.");
      }

      transientFailures = 0;
      const task = data.task;
      setProgress(task.progress || 0);
      setProgressText(task.message || "Processing video");
      setLiveTask({
        _id: `live-${task.taskId || taskId}`,
        title: title.trim() || task.title || "Splitting reels...",
        sourceType: task.mode || mode,
        chunkDuration: task.chunkDuration || chunkDuration,
        status: task.status,
        clips: Array.isArray(task.clips) ? task.clips : [],
      });

      if (task.status === "done") {
        return task;
      }

      if (task.status === "error") {
        throw new Error(task.error || task.message || "Video split failed.");
      }
    }
  };

  const sendChunkOnce = (uploadId, offset, chunkBlob, totalSize) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(
        "POST",
        `/api/splitter/upload?uploadId=${encodeURIComponent(uploadId)}&offset=${offset}`
      );
      xhr.withCredentials = true;
      xhr.timeout = 120000;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");

      xhr.upload.onprogress = (event) => {
        if (totalSize > 0) {
          const uploadedBytes = Math.min(totalSize, offset + (event.loaded || 0));
          const uploadPct = Math.round((uploadedBytes / totalSize) * 100);
          setProgress(Math.max(1, Math.min(10, Math.round(uploadPct / 10))));
          setProgressText(`Uploading video (${uploadPct}%)...`);
        }
      };

      xhr.onload = () => {
        let data = {};
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        } catch {
          data = { message: xhr.responseText || "Upload chunk failed." };
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          const err = new Error(data.message || data.error || "Upload chunk failed.");
          err.status = xhr.status;
          err.retryable = xhr.status >= 500 || xhr.status === 408 || xhr.status === 429;
          reject(err);
        }
      };

      xhr.onerror = () => {
        const msg =
          typeof navigator !== "undefined" && navigator.onLine === false
            ? "You appear to be offline. Reconnect and try again."
            : "Video upload failed. Check your connection and try again.";
        const err = new Error(msg);
        err.retryable = true;
        reject(err);
      };

      xhr.ontimeout = () => {
        const err = new Error("Video upload timed out. Check your connection and try again.");
        err.retryable = true;
        reject(err);
      };

      xhr.onabort = () => {
        const err = new Error("Upload was cancelled.");
        err.retryable = false;
        reject(err);
      };

      xhr.send(chunkBlob);
    });

  const sendChunkWithRetry = async (uploadId, offset, chunkBlob, totalSize) => {
    const maxAttempts = 4;
    let lastError;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await sendChunkOnce(uploadId, offset, chunkBlob, totalSize);
      } catch (err) {
        lastError = err;
        if (!err.retryable || attempt === maxAttempts) {
          throw err;
        }
        const uploadPct = totalSize > 0 ? Math.round((offset / totalSize) * 100) : 0;
        setProgressText(`Uploading video (${uploadPct}%) - retrying chunk (${attempt}/${maxAttempts - 1})...`);
        await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** (attempt - 1)));
      }
    }

    throw lastError;
  };

  const uploadVideoInChunks = async (file) => {
    if (!file || file.size <= 0) {
      throw new Error("The selected video file is empty.");
    }

    try {
      await file.slice(0, 1).arrayBuffer();
    } catch {
      throw new Error("Could not read the selected video file from disk. Please re-select it and try again.");
    }

    setProgressText("Initializing video upload...");
    let initRes;
    try {
      initRes = await fetch("/api/splitter/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "init",
          fileName: file.name,
          fileSize: file.size,
          title: title.trim(),
          chunkDuration,
        }),
      });
    } catch {
      throw new Error(
        typeof navigator !== "undefined" && navigator.onLine === false
          ? "You appear to be offline. Reconnect and try again."
          : "Could not reach the upload server. Make sure VidSplit is running and try again."
      );
    }

    const initData = await initRes.json().catch(() => ({}));
    if (!initRes.ok || !initData.uploadId) {
      throw new Error(initData.message || "Could not initialize video upload.");
    }

    const { uploadId, chunkSize = 3 * 1024 * 1024 } = initData;

    try {
      let offset = 0;
      while (offset < file.size) {
        const end = Math.min(offset + chunkSize, file.size);
        const chunkBlob = file.slice(offset, end);
        await sendChunkWithRetry(uploadId, offset, chunkBlob, file.size);
        offset = end;
      }

      setProgress(10);
      setProgressText("Finalizing video upload...");
      const completeRes = await fetch("/api/splitter/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "complete", uploadId }),
      });
      const completeData = await completeRes.json().catch(() => ({}));
      if (!completeRes.ok) {
        throw new Error(completeData.message || "Could not start video split.");
      }
      const extMatch = /\.([a-z0-9]+)$/i.exec(file.name || "");
      trackVideoUpload({
        fileExtension: extMatch ? extMatch[1] : "",
        fileSizeBytes: file.size,
      });
      return completeData;
    } catch (err) {
      fetch(`/api/splitter/upload?uploadId=${encodeURIComponent(uploadId)}`, {
        method: "DELETE",
        credentials: "include",
        keepalive: true,
      }).catch(() => {});
      throw err;
    }
  };

  const runSplit = async () => {
    setIsProcessing(true);
    setProgress(0);
    setProgressText("Sending video to upload server");

    try {
      let data;

      if (mode === "upload") {
        if (!selectedFile) throw new Error("Select a video file first.");
        data = await uploadVideoInChunks(selectedFile);
      } else {
        const options =
          mode === "local"
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                  mode: "local",
                  title: title.trim(),
                  filePath: sourceValue.trim(),
                  chunkDuration,
                }),
              }
            : {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                  mode: "youtube",
                  title: title.trim(),
                  url: sourceValue.trim(),
                  chunkDuration,
                }),
              };

        const res = await fetch("/api/splitter", options);
        const rawText = await res.text();
        data = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          data = { message: rawText || "Could not start video split." };
        }
        if (!res.ok) throw new Error(data.message || data.error || "Could not start video split.");
      }

      setStatus(`Splitting reels in sequence into: ${data.outputDir || `Downloads/VidSplit Reels/${data.folderName}`}`);
      scrollHistoryToTop();
      return await waitForTask(data.taskId);
    } finally {
      setIsProcessing(false);
    }
  };

  const saveJob = async () => {
    setStatus("");
    setError("");

    if (!user) {
      setError("Login is required before splitting videos into reels.");
      setStatus("Redirecting to login...");
      window.location.href = "/login?next=/splitter";
      return;
    }

    if (!sourceValue.trim()) {
      setError("Add a video source first.");
      return;
    }

    if (chunkDuration < 1) {
      setError("Clip duration must be greater than 0.");
      return;
    }

    let completedTask;
    try {
      completedTask = await runSplit();
      if (!completedTask) return;
    } catch (err) {
      setLiveTask(null);
      setError(err.message || "Video split failed.");
      return;
    }

    const generatedClips = sortClipsInSequence(completedTask.clips || []).map((clip, index) => ({
      _id: `clip-${index + 1}`,
      sequence: clip.sequence ?? index + 1,
      name: clip.name,
      filePath: clip.filePath,
      publicUrl: clip.publicUrl,
      duration: clip.duration || chunkDuration,
      sizeBytes: clip.sizeBytes,
    }));

    trackVideoSplit({
      sourceType: mode,
      clipDuration: chunkDuration,
      clipCount: generatedClips.length,
    });

    const res = await fetch("/api/video-jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        title: title.trim() || completedTask.title || "VidSplit job",
        sourceType: mode,
        sourceValue,
        chunkDuration,
        status: "completed",
        clips: generatedClips,
      }),
    });
    const data = await res.json();

    if (!res.ok) {
      setError(data.message || "Login first, then save video jobs.");
      return;
    }

    const savedJob = {
      ...(data.job || {}),
      _id: data.job?._id || completedTask.folderName || completedTask.outputDir || `job-${Date.now()}`,
      title: data.job?.title || title.trim() || completedTask.title || "VidSplit job",
      sourceType: data.job?.sourceType || mode,
      chunkDuration: data.job?.chunkDuration || chunkDuration,
      status: data.job?.status || "completed",
      clips: sortClipsInSequence(
        Array.isArray(data.clips) && data.clips.length > 0 ? data.clips : generatedClips
      ),
    };

    setLiveTask(null);
    setJobs((current) => [savedJob, ...current.filter((item) => String(item._id) !== String(savedJob._id))]);
    scrollHistoryToTop();
    setStatus(`Split completed. Saved in: ${completedTask.outputDir}`);
    setTitle("");
    setHasCustomTitle(false);
    setSourceValue("");
    setSelectedFile(null);
    await fetchJobs(savedJob);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white/70 p-3 shadow-soft backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/70">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(24,183,165,0.18),transparent_28%),radial-gradient(circle_at_90%_20%,rgba(246,185,91,0.16),transparent_25%)]" />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-slate-950/70">
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            {modes.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`rounded-xl border p-4 text-left transition hover:-translate-y-0.5 ${
                  mode === item.id
                    ? "border-aqua bg-aqua/10 text-aqua"
                    : "border-slate-200 dark:border-white/10"
                }`}
              >
                <span className="block font-black">{item.label}</span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{item.hint}</span>
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {authLoaded && !user ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-aqua/30 bg-aqua/10 p-4">
                <p className="text-sm font-bold text-aqua">
                  Login is required before splitting videos into reels.
                </p>
                <Link className="btn btn-primary" href="/login?next=/splitter">
                  Login
                </Link>
              </div>
            ) : (
              <div className="rounded-lg border border-aqua/25 bg-aqua/10 p-4">
                <p className="text-sm font-bold text-aqua">
                  {authLoaded && user
                    ? `Logged in as ${user.name}. Split reels and full video split history will be saved.`
                    : "Checking session..."}
                </p>
              </div>
            )}

            <label className="grid gap-2 font-bold">
              Project title
              <input
                value={title}
                onChange={(event) => {
                  const next = event.target.value;
                  setTitle(next);
                  setHasCustomTitle(next.trim().length > 0);
                }}
                placeholder="Episode 1 clips"
              />
            </label>

            {mode === "upload" && (
              <div
                className={`grid min-h-56 place-items-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                  isDragging ? "border-aqua bg-aqua/10" : "border-slate-300 bg-slate-50 dark:border-white/15 dark:bg-white/5"
                }`}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDragging(false);
                  handleFile(event.dataTransfer.files?.[0]);
                }}
              >
                <div className="min-w-0 max-w-full">
                  <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-aqua/15 text-sm font-black text-aqua">
                    UP
                  </div>
                  <p className="break-all text-base font-black sm:text-lg">
                    {selectedFile ? selectedFile.name : "Drop video file here"}
                  </p>
                  <p className="muted mt-1 text-sm">MP4, MOV, WEBM, MKV and other browser-supported video files</p>
                  <button className="btn btn-soft mt-5" type="button" onClick={() => fileInputRef.current?.click()}>
                    Select video
                  </button>
                  <input
                    ref={fileInputRef}
                    className="hidden"
                    type="file"
                    accept="video/*"
                    onChange={(event) => {
                      handleFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </div>
              </div>
            )}

            {mode === "local" && (
              <label className="grid gap-2 font-bold">
                Local file path
                <input
                  value={sourceValue}
                  onChange={(event) => setSourceValue(event.target.value)}
                  placeholder="E:\\Videos\\movie.mkv"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Paste a full path from your PC. Sequence reels are saved directly in a new folder inside your Downloads folder.
                </span>
              </label>
            )}

            {mode === "youtube" && (
              <label className="grid gap-2 font-bold">
                YouTube URL
                <input
                  value={sourceValue}
                  onChange={(event) => setSourceValue(event.target.value)}
                  placeholder="https://youtu.be/..."
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Paste a YouTube video URL. The backend will download it and save the split clips in a new folder inside your Downloads folder.
                </span>
              </label>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <label className="grid gap-2 font-bold">
                Video length in minutes
                <input
                  type="number"
                  min="1"
                  value={videoLengthMinutes}
                  onChange={(event) => setVideoLengthMinutes(Number(event.target.value))}
                />
              </label>

              <label className="grid gap-2 font-bold">
                Clip duration in seconds
                <input
                  type="number"
                  min="1"
                  value={chunkDuration}
                  onChange={(event) => setChunkDuration(Number(event.target.value))}
                />
              </label>
            </div>

            <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-slate-100 p-4 dark:bg-white/5">
              <div className="flex items-start justify-between gap-4 text-sm font-bold">
                <span className="min-w-0 break-words">{progressText}</span>
                <span className="shrink-0">{progress}%</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-white dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-aqua to-gold transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="grid gap-2 text-xs font-semibold text-slate-500 sm:grid-cols-3 dark:text-slate-400">
                <span>Estimated clips: {estimatedClips}</span>
                <span>{user ? "Account: Signed in" : "Account: Login required"}</span>
                <span>{user ? "History: enabled" : "History: login required"}</span>
              </div>
            </div>

            <button className="btn btn-primary" type="button" onClick={saveJob} disabled={isProcessing || !authLoaded}>
              {isProcessing ? "Processing..." : user ? "Split and save job" : "Login to split reels"}
            </button>
            {error && <p className="field-error break-words">{error}</p>}
            {status && <p className="success-message break-all">{status}</p>}
          </div>
        </section>

        <aside className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-slate-950 p-5 text-white sm:p-6 dark:border-white/10">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow">Splitter only</p>
              <h2 className="text-2xl font-black">Split history</h2>
            </div>
            <div className="flex items-center gap-2">
              {jobs.length > 0 && (
                <button
                  type="button"
                  onClick={clearHistory}
                  disabled={isClearingHistory || isProcessing}
                  className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-500/20 hover:text-red-200 disabled:opacity-50"
                >
                  {isClearingHistory ? "Clearing..." : "Clear history"}
                </button>
              )}
              <span className="rounded-full bg-aqua/15 px-3 py-1 text-sm font-black text-aqua">{jobs.length}</span>
            </div>
          </div>

          <div className="mb-5 grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-white/10 p-3">
              <p className="text-xs text-slate-300">Length</p>
              <strong>{videoLengthMinutes}m</strong>
            </div>
            <div className="rounded-lg bg-white/10 p-3">
              <p className="text-xs text-slate-300">Clip size</p>
              <strong>{chunkDuration}s</strong>
            </div>
            <div className="rounded-lg bg-white/10 p-3">
              <p className="text-xs text-slate-300">Estimate</p>
              <strong>{estimatedClips}</strong>
            </div>
          </div>

          <div
            ref={historyScrollRef}
            className="flex min-w-0 flex-col gap-4 max-h-[760px] overflow-y-auto pr-1"
          >
            {liveTask && <SequenceReelCard key={liveTask._id} job={liveTask} isLive />}
            {jobs.length === 0 && !liveTask ? (
              <div className="rounded-xl border border-dashed border-white/15 p-8 text-center">
                <p className="font-black">No split jobs yet.</p>
                <p className="mt-2 text-sm text-slate-300">
                  {user
                    ? "Split a video on the left to generate sequential reels."
                    : "Login first to split videos into sequential reels and save history."}
                </p>
              </div>
            ) : (
              jobs.map((job, index) => (
                <SequenceReelCard
                  key={job._id}
                  job={job}
                  isLatest={!liveTask && index === 0}
                  defaultExpanded={!liveTask && index === 0}
                />
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
