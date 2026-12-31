"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import FallbackState from "./FallbackState";
import SkeletonCard from "./SkeletonCard";
import Toast from "./Toast";
import { trackYouTubeDownload } from "../lib/analytics";

const platforms = [
  {
    id: "youtube",
    title: "YouTube",
    description: "Videos and playlists",
    placeholder: "https://www.youtube.com/watch?v=... or playlist URL",
    match: /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i,
  },
  {
    id: "instagram",
    title: "Instagram",
    description: "Reels and videos",
    placeholder: "https://www.instagram.com/reel/...",
    match: /^(https?:\/\/)?(www\.)?instagram\.com\/(reel|p|tv)\//i,
  },
  {
    id: "facebook",
    title: "Facebook",
    description: "Reels and videos",
    placeholder: "https://www.facebook.com/.../videos/...",
    match: /^(https?:\/\/)?(www\.)?(facebook\.com|fb\.watch)\//i,
  },
];

const youtubeDownloadModes = [
  { id: "video", label: "Video download", hint: "Single video or Short" },
  { id: "playlist", label: "Playlist download", hint: "All videos in playlist" },
];

const qualityOptions = ["best", "1080p", "720p", "480p"];
const formatOptions = ["mp4", "mp3"];

function formatDuration(seconds) {
  if (!seconds) return "Unknown";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

async function readJsonSafely(response) {
  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return {
      message: response.ok
        ? "The server returned an empty response."
        : "The server returned an unexpected response. Check the terminal for details.",
    };
  }
}

function triggerBrowserDownload(downloadUrl, fileName) {
  if (!downloadUrl) return;
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = fileName || "vidsplit-download";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    link.remove();
  }, 15000);
}

export default function DownloaderClient() {
  const [platform, setPlatform] = useState("youtube");
  const [youtubeMode, setYoutubeMode] = useState("video");
  const [user, setUser] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [url, setUrl] = useState("");
  const [quality, setQuality] = useState("best");
  const [format, setFormat] = useState("mp4");
  const [mediaInfo, setMediaInfo] = useState(null);
  const [selectedPlaylistIndices, setSelectedPlaylistIndices] = useState([]);
  const [history, setHistory] = useState([]);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("Waiting for URL");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [toast, setToast] = useState(null);
  const [isLoadingInfo, setIsLoadingInfo] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [activeDownloadId, setActiveDownloadId] = useState("");
  const [isStopping, setIsStopping] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [lastDownload, setLastDownload] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const selectedPlatform = useMemo(
    () => platforms.find((item) => item.id === platform) || platforms[0],
    [platform]
  );

  const isValidUrl = selectedPlatform.match.test(url.trim());

  const loadUser = async () => {
    try {
      const res = await fetch("/api/auth/me", {
        cache: "no-store",
        credentials: "include",
      });
      if (!res.ok) {
        setUser(null);
        return;
      }
      const data = await readJsonSafely(res);
      setUser(data.user || null);
    } catch {
      setUser(null);
    } finally {
      setAuthLoaded(true);
    }
  };

  const loadHistory = async ({ silent = false } = {}) => {
    try {
      if (!silent) setHistoryLoading(true);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`/api/history?ts=${Date.now()}`, {
        cache: "no-store",
        credentials: "include",
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return;
      const data = await readJsonSafely(res);
      setHistory(data.downloads || []);
    } catch {
      if (!silent) setHistory([]);
    } finally {
      if (!silent) setHistoryLoading(false);
    }
  };

  const clearForm = () => {
    setUrl("");
    setMediaInfo(null);
    setSelectedPlaylistIndices([]);
    setLastDownload(null);
    setError("");
    setStatus("");
    setProgress(0);
    setProgressText("Waiting for URL");
  };

  const stopDownload = async (targetId = activeDownloadId) => {
    if (!targetId || isStopping) return;
    setIsStopping(true);
    setProgressText("Stopping download...");
    try {
      const res = await fetch("/api/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "stop", id: targetId }),
      });
      if (res.ok) {
        setToast({ type: "error", message: "Stopping download..." });
        loadHistory({ silent: true });
      }
    } finally {
      setIsStopping(false);
    }
  };

  const removeHistoryItem = async (id) => {
    if (!id) return;
    setHistory((prev) => prev.filter((item) => String(item._id) !== String(id)));
    if (String(activeDownloadId) === String(id)) {
      setActiveDownloadId("");
      setIsDownloading(false);
    }
    await fetch(`/api/history?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "include",
    }).catch(() => {});
  };

  const clearHistory = async () => {
    if (history.length === 0 || isClearingHistory) return;
    if (typeof window !== "undefined" && !window.confirm("Clear all download history?")) {
      return;
    }
    setIsClearingHistory(true);
    try {
      const res = await fetch("/api/history", {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setHistory([]);
        setActiveDownloadId("");
        setIsDownloading(false);
        setToast({ type: "success", message: "Download history cleared." });
      }
    } finally {
      setIsClearingHistory(false);
    }
  };

  useEffect(() => {
    loadUser();
    loadHistory();
  }, []);

  const hasActiveHistory = useMemo(
    () => history.some((item) => item.status === "processing" || item.status === "queued"),
    [history]
  );

  useEffect(() => {
    if (isDownloading || !hasActiveHistory) return undefined;
    const timer = setInterval(() => {
      loadHistory({ silent: true });
    }, 1500);
    return () => clearInterval(timer);
  }, [isDownloading, hasActiveHistory]);

  const resetForPlatform = (nextPlatform) => {
    setPlatform(nextPlatform);
    if (nextPlatform === "youtube") {
      setYoutubeMode("video");
    }
    setUrl("");
    setMediaInfo(null);
    setSelectedPlaylistIndices([]);
    setError("");
    setStatus("");
    setProgress(0);
    setProgressText("Waiting for URL");
  };

  const activeMode = platform === "youtube" ? youtubeMode : "auto";

  const fetchInfo = async () => {
    setError("");
    setStatus("");
    setMediaInfo(null);
    setLastDownload(null);

    if (!url.trim()) {
      setError("Paste a URL first.");
      setToast({ type: "error", message: "Paste a URL first." });
      return;
    }

    if (!isValidUrl) {
      setError(`Paste a valid ${selectedPlatform.title} URL.`);
      setToast({ type: "error", message: `Invalid ${selectedPlatform.title} URL.` });
      return;
    }

    if (platform === "youtube" && youtubeMode === "playlist" && !/[?&]list=/i.test(url.trim())) {
      setError("Paste a YouTube playlist URL containing list=...");
      setToast({ type: "error", message: "Paste a YouTube playlist URL." });
      return;
    }

    setIsLoadingInfo(true);
    setProgress(20);
    setProgressText(youtubeMode === "playlist" && platform === "youtube" ? "Fetching playlist info" : "Fetching media info");

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(
        `/api/download/${platform}?url=${encodeURIComponent(url.trim())}&mode=${encodeURIComponent(activeMode)}`,
        {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      const data = await readJsonSafely(res);

      if (!res.ok) {
        setProgress(0);
        setProgressText("Waiting for URL");
        setError(data.message || "Could not fetch media info. Login may be required.");
        setToast({ type: "error", message: data.message || "Could not fetch media info." });
        return;
      }

      setMediaInfo(data.info);
      setSelectedPlaylistIndices(
        data.info?.isPlaylist && Array.isArray(data.info?.playlistItems)
          ? data.info.playlistItems.map((item) => item.index)
          : []
      );
      setProgress(40);
      setProgressText("Ready to download");
      setStatus("Media info loaded. Choose quality and format.");
      setToast({ type: "success", message: "Media info loaded." });
    } catch (err) {
      const isTimeout = err?.name === "AbortError";
      setProgress(0);
      setProgressText(isTimeout ? "Request timed out" : "Request failed");
      const message = isTimeout
        ? "Media info request timed out. Check the URL or try again."
        : "Could not reach the server to fetch media info. Please try again.";
      setError(message);
      setToast({
        type: "error",
        message: isTimeout ? "Media info request timed out." : "Media info request failed.",
      });
    } finally {
      setIsLoadingInfo(false);
    }
  };

  const runDownload = async () => {
    setError("");
    setStatus("");

    if (!mediaInfo) {
      setError("Fetch media info before downloading.");
      setToast({ type: "error", message: "Fetch media info before downloading." });
      return;
    }

    if (
      mediaInfo.isPlaylist &&
      Array.isArray(mediaInfo.playlistItems) &&
      mediaInfo.playlistItems.length > 0 &&
      selectedPlaylistIndices.length === 0
    ) {
      setError("Select at least 1 playlist video to download.");
      setToast({ type: "error", message: "Select at least 1 playlist video." });
      return;
    }

    setIsDownloading(true);
    setProgress(5);
    setProgressText("Starting download");

    const upsertHistoryItem = (doc) => {
      if (!doc?._id) return;
      setHistory((prev) => [
        doc,
        ...prev.filter((item) => String(item._id) !== String(doc._id)),
      ]);
    };

    try {
      const controller = new AbortController();
      const requestTimer = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(`/api/download/${platform}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        signal: controller.signal,
        body: JSON.stringify({
          url: url.trim(),
          quality,
          format,
          mode: activeMode,
          selectedIndices:
            mediaInfo?.isPlaylist && mediaInfo.playlistItems?.length > 0
              ? selectedPlaylistIndices
              : undefined,
          prefetchedInfo: mediaInfo,
        }),
      });
      clearTimeout(requestTimer);
      const data = await readJsonSafely(res);

      if (!res.ok) {
        setProgress(0);
        setProgressText("Download failed");
        const msg =
          res.status === 401
            ? "Please login first to download videos to your Download folder."
            : data.message || "Download failed.";
        setError(msg);
        setToast({ type: "error", message: msg });
        loadHistory({ silent: true });
        return;
      }

      let currentDoc = data.download;
      setActiveDownloadId(currentDoc?._id ? String(currentDoc._id) : "");
      upsertHistoryItem(currentDoc);

      if (currentDoc?._id && (currentDoc.status === "processing" || currentDoc.status === "queued")) {
        let failures = 0;
        while (mountedRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 750));
          if (!mountedRef.current) return;
          try {
            const pollRes = await fetch(
              `/api/history?id=${encodeURIComponent(currentDoc._id)}&ts=${Date.now()}`,
              { cache: "no-store", credentials: "include" }
            );
            const pollData = await readJsonSafely(pollRes);
            if (!pollRes.ok || !pollData.download) {
              failures += 1;
              if (failures > 5) break;
              continue;
            }
            failures = 0;
            currentDoc = pollData.download;
            upsertHistoryItem(currentDoc);
            setProgress(currentDoc.progress ?? 0);
            setProgressText(currentDoc.progressText || "Downloading...");

            if (currentDoc.status === "completed" || currentDoc.status === "failed") {
              break;
            }
          } catch {
            failures += 1;
            if (failures > 5) break;
          }
        }
      }

      if (currentDoc?.status === "failed") {
        setProgress(currentDoc.progress ?? 0);
        setProgressText(currentDoc.progressText || "Not downloaded");
        const errMsg = currentDoc.errorMessage || "Download failed.";
        setError(errMsg);
        setToast({ type: "error", message: errMsg });
        loadHistory({ silent: true });
        return;
      }

      if (platform === "youtube" && currentDoc?.status === "completed") {
        trackYouTubeDownload({
          format,
          quality,
          isPlaylist: Boolean(mediaInfo?.isPlaylist),
          itemCount: currentDoc?.completedItems || currentDoc?.files?.length || 1,
        });
      }

      setProgress(100);
      setProgressText(currentDoc?.progressText || "Download completed");
      const savedWhere = currentDoc?.outputPath ? ` Saved locally at: ${currentDoc.outputPath}` : "";
      const okMsg =
        currentDoc?.skippedItems > 0
          ? `Downloaded ${currentDoc.completedItems}/${currentDoc.totalItems} (${currentDoc.skippedItems} not downloaded).${savedWhere}`
          : `Download completed.${savedWhere}`;
      setStatus(okMsg);
      setToast({
        type: "success",
        message:
          currentDoc?.skippedItems > 0
            ? `Downloaded ${currentDoc.completedItems}/${currentDoc.totalItems} (${currentDoc.skippedItems} not downloaded).`
            : "Download completed and saved locally!",
      });
      setLastDownload(currentDoc || null);
      loadHistory({ silent: true });

      if (currentDoc?.downloadUrl && (!currentDoc.files || currentDoc.files.length <= 1)) {
        triggerBrowserDownload(currentDoc.downloadUrl, currentDoc.outputFileName);
      }
    } catch {
      setProgress(0);
      setProgressText("Download failed");
      setError("Could not start download. Please try again.");
      setToast({ type: "error", message: "Could not start download." });
      loadHistory({ silent: true });
    } finally {
      setActiveDownloadId("");
      setIsStopping(false);
      setIsDownloading(false);
    }
  };

  return (
    <div className="relative min-h-[760px] overflow-hidden rounded-2xl border border-slate-200 bg-white/70 p-3 shadow-soft backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/70">
      <Toast type={toast?.type} message={toast?.message} onClose={() => setToast(null)} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(24,183,165,0.18),transparent_28%),radial-gradient(circle_at_86%_8%,rgba(246,185,91,0.16),transparent_25%)]" />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:min-h-[720px] dark:border-white/10 dark:bg-slate-950/70">
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            {platforms.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => resetForPlatform(item.id)}
                className={`rounded-xl border p-4 text-left transition hover:-translate-y-0.5 ${
                  platform === item.id
                    ? "border-aqua bg-aqua/10 text-aqua"
                    : "border-slate-200 dark:border-white/10"
                }`}
              >
                <span className="block font-black">{item.title}</span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{item.description}</span>
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {authLoaded && !user && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-aqua/30 bg-aqua/10 p-4">
                <p className="text-sm font-bold text-aqua">
                  Login is required before downloading videos to your Downloads folder.
                </p>
                <Link className="btn btn-primary" href="/login?next=/downloader">
                  Login
                </Link>
              </div>
            )}

            {platform === "youtube" && (
              <div className="grid gap-2">
                <span className="text-sm font-bold">YouTube download option</span>
                <div className="grid gap-3 sm:grid-cols-2">
                  {youtubeDownloadModes.map((item) => {
                    const selected = youtubeMode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setYoutubeMode(item.id);
                          setMediaInfo(null);
                          setLastDownload(null);
                          setError("");
                          setStatus("");
                          setProgress(0);
                          setProgressText("Waiting for URL");
                        }}
                        className={`rounded-xl border p-3.5 text-left transition ${
                          selected
                            ? "border-aqua bg-aqua/15 text-aqua ring-1 ring-aqua/40"
                            : "border-slate-200 hover:border-aqua/40 dark:border-white/10"
                        }`}
                      >
                        <span className="block text-sm font-black">{item.label}</span>
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {item.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="grid gap-2 font-bold">
              {platform === "youtube"
                ? youtubeMode === "playlist"
                  ? "YouTube Playlist URL"
                  : "YouTube Video URL"
                : `${selectedPlatform.title} URL`}
              <input
                value={url}
                onChange={(event) => {
                  const nextUrl = event.target.value;
                  setUrl(nextUrl);
                  if (platform === "youtube" && /youtube\.com\/playlist\?/i.test(nextUrl)) {
                    setYoutubeMode("playlist");
                  }
                  setMediaInfo(null);
                  setError("");
                  setStatus("");
                  setProgress(0);
                  setProgressText("Waiting for URL");
                }}
                placeholder={
                  platform === "youtube"
                    ? youtubeMode === "playlist"
                      ? "https://www.youtube.com/playlist?list=..."
                      : "https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    : selectedPlatform.placeholder
                }
              />
            </label>

            <div className="flex flex-wrap gap-3">
              <button className="btn btn-soft flex-1 sm:flex-initial" type="button" onClick={fetchInfo} disabled={isLoadingInfo || isDownloading}>
                {isLoadingInfo
                  ? "Loading info..."
                  : platform === "youtube" && youtubeMode === "playlist"
                    ? "Fetch playlist info"
                    : "Fetch video info"}
              </button>
              {(url || mediaInfo || error || status) && (
                <button
                  className="btn btn-soft"
                  type="button"
                  onClick={clearForm}
                  disabled={isLoadingInfo || isDownloading}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="min-h-[240px] sm:min-h-[340px]">
              {isLoadingInfo && (
                <article className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
                  <div className="skeleton h-52 w-full" />
                  <div className="mt-4 grid gap-3">
                    <div className="skeleton h-5 w-3/4" />
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="skeleton h-4" />
                      <div className="skeleton h-4" />
                      <div className="skeleton h-4" />
                    </div>
                  </div>
                </article>
              )}

              {!isLoadingInfo && !mediaInfo && (
                <article className="grid min-h-[330px] place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center dark:border-white/10 dark:bg-white/5">
                  <div>
                    <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-aqua/10 text-sm font-black text-aqua">
                      URL
                    </div>
                    <h2 className="text-xl font-black">Downloader preview will appear here</h2>
                    <p className="muted mt-2 max-w-sm">Paste a YouTube URL and fetch info to show thumbnail, title, duration, and download options.</p>
                  </div>
                </article>
              )}

              {!isLoadingInfo && mediaInfo && (
                <article className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5">
                {mediaInfo.thumbnail ? (
                  <img className="h-52 w-full object-cover" src={mediaInfo.thumbnail} alt={mediaInfo.title} />
                ) : (
                  <div className="grid h-52 place-items-center bg-slate-200 text-slate-500 dark:bg-slate-800">
                    No thumbnail
                  </div>
                )}
                <div className="flex min-w-0 flex-col gap-3 p-4">
                  <h2 className="break-words text-lg font-black sm:text-xl">{mediaInfo.title}</h2>
                  <div className="grid gap-2 text-sm font-semibold text-slate-500 sm:grid-cols-3 dark:text-slate-400">
                    <span>Duration: {formatDuration(mediaInfo.duration)}</span>
                    <span>{mediaInfo.isPlaylist ? `${mediaInfo.playlistCount} playlist items` : "Single media"}</span>
                    <span>Platform: {selectedPlatform.title}</span>
                  </div>

                  {mediaInfo.isPlaylist && Array.isArray(mediaInfo.playlistItems) && mediaInfo.playlistItems.length > 0 && (
                    <div className="mt-2 flex min-w-0 flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-900/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black uppercase tracking-wider text-aqua">
                          Playlist videos ({selectedPlaylistIndices.length} / {mediaInfo.playlistItems.length} selected)
                        </span>
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedPlaylistIndices(mediaInfo.playlistItems.map((item) => item.index))
                            }
                            className="rounded-lg bg-aqua/15 px-2.5 py-1 font-black text-aqua hover:bg-aqua/25"
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPlaylistIndices([])}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 font-bold text-slate-600 dark:border-white/15 dark:text-slate-300"
                          >
                            Deselect all
                          </button>
                        </div>
                      </div>

                      <div className="flex max-h-72 min-w-0 flex-col gap-1.5 overflow-y-auto pr-1">
                        {mediaInfo.playlistItems.map((item) => {
                          const checked = selectedPlaylistIndices.includes(item.index);
                          return (
                            <label
                              key={`${item.index}-${item.id || item.title}`}
                              className={`flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border p-2 text-xs transition ${
                                checked
                                  ? "border-aqua/40 bg-aqua/10"
                                  : "border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedPlaylistIndices((prev) =>
                                    prev.includes(item.index)
                                      ? prev.filter((idx) => idx !== item.index)
                                      : [...prev, item.index].sort((a, b) => a - b)
                                  )
                                }
                                className="!h-4 !w-4 shrink-0 !p-0 accent-aqua"
                              />
                              <span className="shrink-0 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-black text-aqua dark:bg-black/50">
                                #{String(item.index).padStart(2, "0")}
                              </span>
                              {item.thumbnail ? (
                                <img
                                  src={item.thumbnail}
                                  alt=""
                                  className="h-9 w-14 shrink-0 rounded object-cover"
                                />
                              ) : null}
                              <span className="min-w-0 flex-1 truncate font-bold text-slate-800 dark:text-white">
                                {item.title}
                              </span>
                              {item.duration ? (
                                <span className="shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  {formatDuration(item.duration)}
                                </span>
                              ) : null}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </article>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="grid gap-2 font-bold">
                Quality
                <select value={quality} onChange={(event) => setQuality(event.target.value)} disabled={format === "mp3"}>
                  {qualityOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-2 font-bold">
                Format
                <select value={format} onChange={(event) => setFormat(event.target.value)}>
                  {formatOptions.map((option) => (
                    <option key={option} value={option}>
                      {option.toUpperCase()}
                    </option>
                  ))}
                </select>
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
            </div>

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <button
                className="btn btn-primary"
                type="button"
                disabled={
                  isDownloading ||
                  isLoadingInfo ||
                  !mediaInfo ||
                  (Boolean(mediaInfo?.isPlaylist && mediaInfo.playlistItems?.length > 0) &&
                    selectedPlaylistIndices.length === 0)
                }
                onClick={runDownload}
              >
                {isDownloading
                  ? "Downloading..."
                  : platform === "youtube" && (youtubeMode === "playlist" || mediaInfo?.isPlaylist)
                    ? mediaInfo?.playlistItems?.length > 0
                      ? selectedPlaylistIndices.length === 0
                        ? "Select at least 1 video"
                        : selectedPlaylistIndices.length === mediaInfo.playlistItems.length
                          ? `Download All (${mediaInfo.playlistItems.length} · ${format.toUpperCase()})`
                          : `Download Selected (${selectedPlaylistIndices.length} · ${format.toUpperCase()})`
                      : `Download Playlist (${format.toUpperCase()})`
                    : `Download Video (${format.toUpperCase()})`}
              </button>
              {isDownloading && activeDownloadId && (
                <button
                  type="button"
                  onClick={() => stopDownload(activeDownloadId)}
                  disabled={isStopping}
                  className="btn border border-red-400/40 bg-red-500/15 text-red-600 hover:bg-red-500/25 dark:text-red-200"
                >
                  {isStopping ? "Stopping..." : "Stop download"}
                </button>
              )}
              {lastDownload?.downloadUrl && (
                <a className="btn btn-soft" href={lastDownload.downloadUrl} download={lastDownload.outputFileName || true}>
                  Save to Downloads
                </a>
              )}
            </div>

            {lastDownload?.files?.length > 1 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black">Playlist files ({lastDownload.files.length})</p>
                  <button
                    type="button"
                    className="rounded-lg bg-aqua px-3 py-1.5 text-xs font-black text-slate-950"
                    onClick={() => {
                      lastDownload.files.forEach((file, idx) => {
                        setTimeout(() => {
                          triggerBrowserDownload(file.downloadUrl, file.name);
                        }, idx * 400);
                      });
                    }}
                  >
                    Download all
                  </button>
                </div>
                <div className="flex max-h-48 min-w-0 flex-col gap-2 overflow-y-auto">
                  {lastDownload.files.map((file, idx) => (
                    <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-white p-2.5 text-xs dark:bg-slate-900" key={file.name || idx}>
                      <span className="min-w-0 flex-1 truncate font-semibold">{file.name}</span>
                      <a
                        className="shrink-0 rounded-md bg-aqua px-2.5 py-1 font-black text-slate-950"
                        href={file.downloadUrl}
                        download={file.name || true}
                      >
                        Download
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div className="min-h-[260px]">
                <FallbackState
                  eyebrow="Downloader error"
                  title="This download step failed."
                  message={error}
                  onRetry={() => {
                    setError("");
                    if (mediaInfo) runDownload();
                    else fetchInfo();
                  }}
                  actionLabel="Retry"
                />
              </div>
            )}
            {status && <p className="success-message break-words">{status}</p>}
          </div>
        </section>

        <aside className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-slate-950 p-4 text-white sm:p-6 dark:border-white/10">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="eyebrow">Downloader only</p>
              <h2 className="text-2xl font-black">Download history</h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={clearHistory}
                  disabled={isClearingHistory}
                  className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-500/20 hover:text-red-200 disabled:opacity-50"
                >
                  {isClearingHistory ? "Clearing..." : "Clear"}
                </button>
              )}
              <span className="rounded-full bg-aqua/15 px-3 py-1 text-sm font-black text-aqua">{history.length}</span>
            </div>
          </div>

          <div className="flex max-h-[720px] min-w-0 flex-col gap-3 overflow-y-auto pr-1">
            {historyLoading ? (
              <>
                <SkeletonCard rows={2} />
                <SkeletonCard rows={2} />
              </>
            ) : history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 p-8 text-center">
                <p className="font-black">No download history yet.</p>
                <p className="mt-2 text-sm text-slate-300">
                  Login, fetch video info, and click Download to save completed downloads here.
                </p>
              </div>
            ) : (
              history.map((item) => {
                const itemPct =
                  item.status === "completed"
                    ? 100
                    : Number.isFinite(item.progress)
                      ? item.progress
                      : 0;
                const statuses = Array.isArray(item.itemStatuses) ? item.itemStatuses : [];
                const downloadedCount =
                  statuses.length > 0
                    ? statuses.filter((s) => s.status === "downloaded").length
                    : item.status === "completed"
                      ? item.completedItems || 1
                      : 0;
                const totalCount =
                  statuses.length > 0 ? statuses.length : item.totalItems || 1;
                const notDownloadedCount =
                  statuses.length > 0
                    ? statuses.filter((s) => s.status === "failed").length
                    : item.status === "failed"
                      ? totalCount
                      : item.skippedItems || 0;

                return (
                  <article className="min-w-0 shrink-0 rounded-xl border border-white/10 bg-white/5 p-4" key={item._id}>
                    <div className="flex min-w-0 flex-col gap-3 sm:flex-row">
                      {item.thumbnail && (
                        <img className="h-36 w-full shrink-0 rounded-lg object-cover sm:h-16 sm:w-24" src={item.thumbnail} alt="" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="min-w-0 flex-1 break-words font-black">
                            {item.title || item.currentVideoTitle || "Untitled download"}
                          </h3>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black ${
                              item.status === "completed"
                                ? "bg-emerald-400/20 text-emerald-300"
                                : item.status === "failed"
                                  ? "bg-red-400/20 text-red-300"
                                  : "bg-aqua/20 text-aqua"
                            }`}
                          >
                            {item.status === "completed"
                              ? "Downloaded"
                              : item.status === "failed"
                                ? `Not downloaded (${itemPct}%)`
                                : `${item.status} · ${itemPct}%`}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                          {item.platform} · {item.format?.toUpperCase() || "MP4"} · {item.quality || "best"}
                        </p>
                        {item.outputPath && (
                          <p className="mt-1 break-all text-[11px] text-slate-400">
                            Saved: {item.outputPath}
                          </p>
                        )}

                        <div className="mt-2.5 flex min-w-0 flex-col gap-1.5">
                          {item.status !== "completed" && (
                            <>
                              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-300">
                                <span className="min-w-0 truncate">
                                  {item.progressText ||
                                    (item.status === "failed" ? "Not downloaded" : "Downloading...")}
                                </span>
                                <span className="shrink-0">{itemPct}%</span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    item.status === "failed"
                                      ? "bg-red-400"
                                      : "bg-gradient-to-r from-aqua to-gold"
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, itemPct))}%` }}
                                />
                              </div>
                            </>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            <span className="text-emerald-300">
                              Downloaded: {downloadedCount}/{totalCount}
                            </span>
                            {notDownloadedCount > 0 && (
                              <span className="text-red-300">
                                Not downloaded: {notDownloadedCount}
                              </span>
                            )}
                          </div>
                        </div>

                        {statuses.length > 0 && (
                          <div className="mt-3 flex max-h-40 min-w-0 flex-col gap-1.5 overflow-y-auto rounded-lg border border-white/10 bg-black/30 p-2">
                            {statuses.map((sub, subIdx) => (
                              <div
                                key={`${sub.index || subIdx}-${sub.title}`}
                                className="flex min-w-0 items-center justify-between gap-2 rounded bg-white/5 px-2 py-1.5 text-[11px]"
                              >
                                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                                  <span className="shrink-0 font-black text-aqua">
                                    #{String(sub.index || subIdx + 1).padStart(2, "0")}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate font-semibold text-white">
                                    {sub.title}
                                  </span>
                                </span>
                                <span className="flex shrink-0 items-center gap-2">
                                  <span
                                    className={`font-black ${
                                      sub.status === "downloaded"
                                        ? "text-emerald-300"
                                        : sub.status === "failed"
                                          ? "text-red-300"
                                          : sub.status === "downloading"
                                            ? "text-aqua"
                                            : "text-slate-400"
                                    }`}
                                  >
                                    {sub.status === "downloaded"
                                      ? "Downloaded"
                                      : sub.status === "failed"
                                        ? `Not downloaded (${sub.progress || 0}%)`
                                        : sub.status === "downloading"
                                          ? `${sub.progress || 0}%`
                                          : "Pending"}
                                  </span>
                                  {sub.status === "downloaded" && sub.downloadUrl && (
                                    <a
                                      href={sub.downloadUrl}
                                      download={sub.fileName || true}
                                      className="rounded bg-aqua px-1.5 py-0.5 text-[10px] font-black text-slate-950"
                                    >
                                      Save
                                    </a>
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {(item.status === "processing" || item.status === "queued") && (
                            <button
                              type="button"
                              onClick={() => stopDownload(item._id)}
                              disabled={isStopping}
                              className="rounded-lg border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-xs font-black text-red-200 hover:bg-red-500/30 disabled:opacity-50"
                            >
                              {isStopping ? "Stopping..." : "Stop download"}
                            </button>
                          )}
                          {item.downloadUrl && item.status === "completed" && statuses.length <= 1 && (
                            <a
                              className="inline-flex rounded-lg bg-aqua px-3 py-1.5 text-xs font-black text-slate-950"
                              href={item.downloadUrl}
                              download={item.outputFileName || true}
                            >
                              Download again
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => removeHistoryItem(item._id)}
                            className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-red-500/20 hover:text-red-200"
                          >
                            Clear
                          </button>
                        </div>
                        {item.errorMessage && <p className="mt-2 break-words text-xs text-red-300">{item.errorMessage}</p>}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
