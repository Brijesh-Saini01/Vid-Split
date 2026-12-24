"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const PAGE_SIZE = 50;

export function sortClipsInSequence(clips = []) {
  return [...clips].sort(
    (a, b) =>
      (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER) ||
      String(a.name || "").localeCompare(String(b.name || ""), undefined, { numeric: true })
  );
}

function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function triggerSingleDownload(clip) {
  if (!clip?.publicUrl) return;
  const link = document.createElement("a");
  link.href = `${clip.publicUrl}?download=1`;
  link.download = clip.name || "reel.mp4";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  setTimeout(() => link.remove(), 15000);
}

function readStoredProgress(storageKey) {
  if (typeof window === "undefined" || !storageKey) return { index: 0, done: [] };
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { index: 0, done: [] };
    const parsed = JSON.parse(raw);
    return {
      index: Number.isInteger(parsed?.index) && parsed.index >= 0 ? parsed.index : 0,
      done: Array.isArray(parsed?.done) ? parsed.done : [],
    };
  } catch {
    return { index: 0, done: [] };
  }
}

export default function SequenceReelCard({ job, isLive = false, isLatest = false, defaultExpanded = true }) {
  const orderedClips = useMemo(() => sortClipsInSequence(job.clips || []), [job.clips]);
  const storageKey = job._id ? `vidsplit-seq-progress:${job._id}` : "";

  const [isExpanded, setIsExpanded] = useState(Boolean(defaultExpanded || isLive || isLatest));
  const [viewMode, setViewMode] = useState("one-by-one");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [doneSequences, setDoneSequences] = useState([]);
  const [jumpInput, setJumpInput] = useState("1");
  const [autoPlayNext, setAutoPlayNext] = useState(false);
  const [shouldAutoPlayCurrent, setShouldAutoPlayCurrent] = useState(false);
  const [isAutoDownloading, setIsAutoDownloading] = useState(false);
  const [previewClipUrl, setPreviewClipUrl] = useState("");
  const [listPage, setListPage] = useState(0);

  const autoDownloadTimerRef = useRef(null);
  const autoDownloadIndexRef = useRef(0);
  const orderedClipsRef = useRef(orderedClips);
  const hydratedKeyRef = useRef("");

  orderedClipsRef.current = orderedClips;

  useEffect(() => {
    if (isLive || isLatest) {
      setIsExpanded(true);
    } else if (!defaultExpanded) {
      setIsExpanded(false);
    }
  }, [isLive, isLatest, defaultExpanded]);

  useEffect(() => {
    if (!storageKey || hydratedKeyRef.current === storageKey) return;
    hydratedKeyRef.current = storageKey;
    const saved = readStoredProgress(storageKey);
    const clampedIndex = orderedClips.length > 0 ? Math.min(saved.index, orderedClips.length - 1) : 0;
    setCurrentIndex(clampedIndex);
    setJumpInput(String(clampedIndex + 1));
    setDoneSequences(saved.done);
  }, [storageKey, orderedClips.length]);

  useEffect(() => {
    if (!storageKey || typeof window === "undefined") return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ index: currentIndex, done: doneSequences })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [storageKey, currentIndex, doneSequences]);

  useEffect(() => {
    if (orderedClips.length === 0) return;
    if (currentIndex >= orderedClips.length) {
      setCurrentIndex(orderedClips.length - 1);
    }
  }, [orderedClips.length, currentIndex]);

  useEffect(() => {
    setJumpInput(String(currentIndex + 1));
  }, [currentIndex]);

  useEffect(() => {
    return () => {
      if (autoDownloadTimerRef.current) {
        clearTimeout(autoDownloadTimerRef.current);
      }
    };
  }, []);

  const stopAutoDownload = () => {
    if (autoDownloadTimerRef.current) {
      clearTimeout(autoDownloadTimerRef.current);
      autoDownloadTimerRef.current = null;
    }
    setIsAutoDownloading(false);
  };

  const markSequenceDone = (seq) => {
    setDoneSequences((prev) => (prev.includes(seq) ? prev : [...prev, seq]));
  };

  const toggleSequenceDone = (seq) => {
    setDoneSequences((prev) =>
      prev.includes(seq) ? prev.filter((item) => item !== seq) : [...prev, seq]
    );
  };

  const goToIndex = (targetIndex, { autoPlay = false } = {}) => {
    if (orderedClips.length === 0) return;
    const clamped = Math.max(0, Math.min(orderedClips.length - 1, targetIndex));
    setShouldAutoPlayCurrent(autoPlay);
    setCurrentIndex(clamped);
  };

  const currentClip = orderedClips[currentIndex] || null;
  const currentSeq = currentClip ? currentClip.sequence ?? currentIndex + 1 : 1;
  const padWidth = Math.max(2, String(orderedClips.length).length);
  const doneSet = useMemo(() => new Set(doneSequences), [doneSequences]);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < orderedClips.length - 1;
  const isCurrentDone = currentClip ? doneSet.has(currentSeq) : false;

  const handleDownloadAndNext = () => {
    if (!currentClip) return;
    triggerSingleDownload(currentClip);
    markSequenceDone(currentSeq);
    if (hasNext) {
      goToIndex(currentIndex + 1, { autoPlay: autoPlayNext });
    }
  };

  const stepAutoDownload = () => {
    const clips = orderedClipsRef.current;
    const idx = autoDownloadIndexRef.current;
    if (idx >= clips.length) {
      stopAutoDownload();
      return;
    }
    const clip = clips[idx];
    const seq = clip.sequence ?? idx + 1;
    setCurrentIndex(idx);
    triggerSingleDownload(clip);
    markSequenceDone(seq);

    if (idx + 1 < clips.length) {
      autoDownloadIndexRef.current = idx + 1;
      autoDownloadTimerRef.current = setTimeout(stepAutoDownload, 1100);
    } else {
      stopAutoDownload();
    }
  };

  const startAutoDownloadFromCurrent = () => {
    if (orderedClips.length === 0 || isAutoDownloading) return;
    autoDownloadIndexRef.current = currentIndex;
    setIsAutoDownloading(true);
    stepAutoDownload();
  };

  const handleJumpSubmit = (event) => {
    event.preventDefault();
    const parsed = Number(jumpInput);
    if (!Number.isFinite(parsed)) return;
    goToIndex(Math.round(parsed) - 1);
  };

  const totalPages = Math.max(1, Math.ceil(orderedClips.length / PAGE_SIZE));
  const clampedPage = Math.min(listPage, totalPages - 1);
  const pagedClips = orderedClips.slice(clampedPage * PAGE_SIZE, (clampedPage + 1) * PAGE_SIZE);
  const activePage = Math.floor(currentIndex / PAGE_SIZE);
  const queueClips = orderedClips.slice(activePage * PAGE_SIZE, (activePage + 1) * PAGE_SIZE);

  return (
    <article
      className={`min-w-0 shrink-0 overflow-hidden rounded-xl border p-4 ${
        isLive || isLatest ? "border-aqua/40 bg-aqua/10" : "border-white/10 bg-white/5"
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            {(isLive || isLatest) && (
              <span className="rounded bg-aqua/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-aqua">
                {isLive ? "Splitting now" : "Current split"}
              </span>
            )}
          </div>
          <h3 className="break-words text-base font-black leading-snug line-clamp-2" title={job.title}>
            {job.title}
          </h3>
          <p className="mt-1 text-xs text-slate-300 sm:text-sm">
            {job.sourceType} - {job.chunkDuration}s clips - {orderedClips.length}{" "}
            {orderedClips.length === 1 ? "reel" : "reels"}
            {isLive ? " ready so far" : ""}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isExpanded && (
            <div className="inline-flex rounded-lg border border-white/15 bg-black/30 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode("one-by-one")}
                className={`rounded-md px-2.5 py-1 transition ${
                  viewMode === "one-by-one" ? "bg-aqua text-slate-950" : "text-slate-300 hover:text-white"
                }`}
              >
                One by one
              </button>
              <button
                type="button"
                onClick={() => setViewMode("all")}
                className={`rounded-md px-2.5 py-1 transition ${
                  viewMode === "all" ? "bg-aqua text-slate-950" : "text-slate-300 hover:text-white"
                }`}
              >
                All ({orderedClips.length})
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-white/20"
          >
            {isExpanded ? "Collapse" : "Show reels"}
          </button>
          <span className="text-xs font-bold text-aqua">
            {isLive ? "splitting..." : job.status}
          </span>
        </div>
      </div>

      {!isExpanded ? null : orderedClips.length === 0 ? (
        <p className="mt-3 text-sm text-slate-300">Waiting for the first reel to finish...</p>
      ) : viewMode === "one-by-one" && currentClip ? (
        <div className="mt-4 flex min-w-0 flex-col gap-3 rounded-xl border border-white/10 bg-black/35 p-3.5 sm:p-4">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="shrink-0 rounded bg-aqua/20 px-2.5 py-1 text-xs font-black text-aqua">
                Reel #{String(currentSeq).padStart(padWidth, "0")} / {orderedClips.length}
              </span>
              {isCurrentDone && (
                <span className="shrink-0 rounded bg-emerald-400/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                  Done
                </span>
              )}
              {currentClip.sizeBytes ? (
                <span className="shrink-0 text-xs text-slate-400">({formatBytes(currentClip.sizeBytes)})</span>
              ) : null}
            </div>

            <span className="shrink-0 text-xs font-semibold text-slate-300">
              Completed: {doneSequences.length} / {orderedClips.length}
            </span>
          </div>

          <p className="break-all rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-white sm:text-sm" title={currentClip.name}>
            {currentClip.name}
          </p>

          {currentClip.publicUrl && (
            <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
              <video
                key={currentClip.publicUrl}
                className="h-full w-full object-contain"
                controls
                autoPlay={shouldAutoPlayCurrent}
                preload="metadata"
                src={currentClip.publicUrl}
                onEnded={() => {
                  markSequenceDone(currentSeq);
                  if (autoPlayNext && hasNext) {
                    goToIndex(currentIndex + 1, { autoPlay: true });
                  }
                }}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!hasPrev || isAutoDownloading}
              onClick={() => goToIndex(currentIndex - 1)}
              className="rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-40"
            >
              Prev
            </button>

            {currentClip.publicUrl && (
              <button
                type="button"
                disabled={isAutoDownloading}
                onClick={handleDownloadAndNext}
                className="flex-1 rounded-lg bg-aqua px-3 py-2 text-xs font-black text-slate-950 transition hover:brightness-105 disabled:opacity-50"
              >
                {hasNext
                  ? `Download #${currentSeq} & Next (#${currentSeq + 1})`
                  : `Download #${currentSeq} (Last reel)`}
              </button>
            )}

            <button
              type="button"
              disabled={!hasNext || isAutoDownloading}
              onClick={() => goToIndex(currentIndex + 1)}
              className="rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-40"
            >
              Next
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {currentClip.publicUrl && (
                <a
                  href={`${currentClip.publicUrl}?download=1`}
                  download={currentClip.name || true}
                  onClick={() => markSequenceDone(currentSeq)}
                  className="rounded-md bg-white/10 px-2.5 py-1.5 font-bold text-white hover:bg-white/20"
                >
                  Download only
                </a>
              )}
              <button
                type="button"
                onClick={() => toggleSequenceDone(currentSeq)}
                className="rounded-md bg-white/10 px-2.5 py-1.5 font-bold text-slate-200 hover:bg-white/20"
              >
                {isCurrentDone ? "Unmark done" : "Mark done"}
              </button>
              {currentClip.publicUrl &&
                (isAutoDownloading ? (
                  <button
                    type="button"
                    onClick={stopAutoDownload}
                    className="rounded-md bg-amber-400/20 px-2.5 py-1.5 font-bold text-amber-200 hover:bg-amber-400/30"
                  >
                    Stop auto-download
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startAutoDownloadFromCurrent}
                    className="rounded-md bg-white/10 px-2.5 py-1.5 font-bold text-aqua hover:bg-white/20"
                  >
                    Auto-download from #{currentSeq}
                  </button>
                ))}
            </div>

            <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5">
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Reel #</span>
                <input
                  type="number"
                  min={1}
                  max={orderedClips.length}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  className="!w-20 !rounded-md !border-white/15 !bg-black/40 !px-2 !py-1 text-xs !text-white"
                />
              </label>
              <button
                type="submit"
                className="rounded-md bg-white/10 px-2.5 py-1.5 font-bold text-white hover:bg-white/20"
              >
                Go
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-300">
              <input
                type="checkbox"
                checked={autoPlayNext}
                onChange={(e) => setAutoPlayNext(e.target.checked)}
                className="!h-3.5 !w-3.5 !rounded !p-0 accent-aqua"
              />
              Auto-play next reel in sequence
            </label>
            {doneSequences.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDoneSequences([]);
                  goToIndex(0);
                }}
                className="text-slate-400 underline hover:text-white"
              >
                Reset to #1
              </button>
            )}
          </div>

          <p className="break-all text-[11px] text-slate-400">{currentClip.filePath}</p>

          <div className="flex min-w-0 flex-col gap-1.5 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <span>
                Sequence queue (#{activePage * PAGE_SIZE + 1}-
                {Math.min((activePage + 1) * PAGE_SIZE, orderedClips.length)})
              </span>
              <span>Click any reel to open</span>
            </div>
            <div className="flex max-h-40 min-w-0 flex-col gap-1 overflow-y-auto pr-1">
              {queueClips.map((clip, offset) => {
                const idx = activePage * PAGE_SIZE + offset;
                const seq = clip.sequence ?? idx + 1;
                const isActive = idx === currentIndex;
                const isDone = doneSet.has(seq);
                return (
                  <button
                    key={clip._id || clip.name}
                    type="button"
                    onClick={() => goToIndex(idx)}
                    className={`flex min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                      isActive
                        ? "border border-aqua/40 bg-aqua/20 text-white"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="shrink-0 font-black text-aqua">
                        #{String(seq).padStart(padWidth, "0")}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{clip.name}</span>
                    </span>
                    <span className="shrink-0 text-[10px] font-bold">
                      {isActive ? (
                        <span className="text-aqua">Playing</span>
                      ) : isDone ? (
                        <span className="text-emerald-300">Done</span>
                      ) : (
                        <span className="text-slate-400">{formatBytes(clip.sizeBytes)}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex min-w-0 flex-col gap-2">
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/25 px-3 py-2 text-xs text-slate-300">
              <span>
                Showing #{clampedPage * PAGE_SIZE + 1} -{" "}
                {Math.min((clampedPage + 1) * PAGE_SIZE, orderedClips.length)} of {orderedClips.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={clampedPage === 0}
                  onClick={() => setListPage((p) => Math.max(0, p - 1))}
                  className="rounded bg-white/10 px-2 py-1 font-bold disabled:opacity-40"
                >
                  Prev page
                </button>
                <button
                  type="button"
                  disabled={clampedPage >= totalPages - 1}
                  onClick={() => setListPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="rounded bg-white/10 px-2 py-1 font-bold disabled:opacity-40"
                >
                  Next page
                </button>
              </div>
            </div>
          )}

          {pagedClips.map((clip, pageOffset) => {
            const actualIndex = clampedPage * PAGE_SIZE + pageOffset;
            const seq = clip.sequence ?? actualIndex + 1;
            const isPreviewOpen = Boolean(clip.publicUrl && previewClipUrl === clip.publicUrl);
            const isDone = doneSet.has(seq);

            return (
              <div className="min-w-0 rounded-lg bg-black/25 p-3 text-sm" key={clip._id || clip.name}>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 basis-52 flex-wrap items-center gap-2">
                    <span className="shrink-0 rounded bg-aqua/20 px-2 py-0.5 text-xs font-black text-aqua">
                      #{String(seq).padStart(padWidth, "0")} / {orderedClips.length}
                    </span>
                    <strong className="min-w-0 break-all">{clip.name}</strong>
                    {clip.sizeBytes ? (
                      <span className="shrink-0 text-xs text-slate-400">({formatBytes(clip.sizeBytes)})</span>
                    ) : null}
                    {isDone && (
                      <span className="shrink-0 rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        Done
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
                      onClick={() => {
                        goToIndex(actualIndex);
                        setViewMode("one-by-one");
                      }}
                    >
                      Open #{seq}
                    </button>
                    {clip.publicUrl && (
                      <>
                        <button
                          type="button"
                          className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
                          onClick={() => setPreviewClipUrl(isPreviewOpen ? "" : clip.publicUrl)}
                        >
                          {isPreviewOpen ? "Hide" : "Play"}
                        </button>
                        <a
                          href={`${clip.publicUrl}?download=1`}
                          download={clip.name || true}
                          onClick={() => markSequenceDone(seq)}
                          className="rounded-md bg-aqua px-2.5 py-1 text-xs font-black text-slate-950"
                        >
                          Download
                        </a>
                      </>
                    )}
                  </div>
                </div>
                <p className="mt-1 break-all text-xs text-slate-400">{clip.filePath}</p>
                {isPreviewOpen && (
                  <div className="mt-3 aspect-video w-full overflow-hidden rounded-lg bg-black">
                    <video className="h-full w-full object-contain" controls preload="metadata" src={clip.publicUrl} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
