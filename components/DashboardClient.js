"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import FallbackState from "./FallbackState";
import SkeletonCard from "./SkeletonCard";

export default function DashboardClient() {
  const [user, setUser] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [downloads, setDownloads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = async () => {
    setLoading(true);
    setError("");

    try {
      const [userRes, jobsRes, historyRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store", credentials: "include" }),
        fetch("/api/video-jobs", { cache: "no-store", credentials: "include" }),
        fetch("/api/history", { cache: "no-store", credentials: "include" }),
      ]);

      if (!userRes.ok) {
        setUser(null);
        return;
      }

      const userData = await userRes.json();
      const jobsData = jobsRes.ok ? await jobsRes.json() : { jobs: [] };
      const historyData = historyRes.ok ? await historyRes.json() : { downloads: [] };
      setUser(userData.user);
      setJobs(jobsData.jobs || []);
      setDownloads(historyData.downloads || []);
    } catch {
      setError("Dashboard data could not be loaded. Check your API or database connection.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const totalClips = useMemo(
    () => jobs.reduce((sum, job) => sum + (Array.isArray(job.clips) ? job.clips.length : 0), 0),
    [jobs]
  );

  if (loading) {
    return (
      <div className="grid gap-5 md:grid-cols-3">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (error) {
    return (
      <FallbackState
        eyebrow="Dashboard error"
        title="Your dashboard could not load."
        message={error}
        onRetry={loadDashboard}
        actionLabel="Retry dashboard"
      />
    );
  }

  if (!user) {
    return (
      <FallbackState
        eyebrow="Login required"
        title="Your creator dashboard is private."
        message="Login to see split history, downloads, saved files, and account settings."
        actionHref="/login"
        actionLabel="Login"
      />
    );
  }

  return (
    <div className="grid gap-6">
      <div className="glass-panel relative min-w-0 overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_10%_15%,rgba(var(--vs-accent-rgb),0.18),transparent_36%),radial-gradient(circle_at_90%_20%,rgba(var(--vs-gold-rgb),0.16),transparent_32%)]" />
        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="min-w-0">
            <span className="inline-flex rounded-full border border-aqua/30 bg-aqua/15 px-3 py-1 text-xs font-black uppercase tracking-widest text-aqua">
              Creator Workspace
            </span>
            <h1 className="section-title mt-3 break-words">Welcome back, {user.name}</h1>
            <p className="muted mt-2 break-all text-sm sm:text-base">{user.email}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/splitter" className="btn btn-primary w-full sm:w-auto">
              Open Split Studio
            </Link>
            <Link href="/downloader" className="btn btn-soft w-full sm:w-auto">
              Open Downloader
            </Link>
            <Link href="/profile" className="btn btn-soft w-full sm:w-auto">
              Profile
            </Link>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card hover-card min-w-0 p-5">
          <p className="muted text-xs font-black uppercase tracking-wider">Split jobs</p>
          <strong className="mt-2 block text-4xl font-black text-aqua">{jobs.length}</strong>
        </div>
        <div className="card hover-card min-w-0 p-5">
          <p className="muted text-xs font-black uppercase tracking-wider">Total reels</p>
          <strong className="mt-2 block text-4xl font-black text-gold">{totalClips}</strong>
        </div>
        <div className="card hover-card min-w-0 p-5">
          <p className="muted text-xs font-black uppercase tracking-wider">Downloads</p>
          <strong className="mt-2 block text-4xl font-black text-aqua">{downloads.length}</strong>
        </div>
        <div className="card hover-card min-w-0 p-5">
          <p className="muted text-xs font-black uppercase tracking-wider">Default clip size</p>
          <strong className="mt-2 block text-4xl font-black text-gold">
            {user.settings?.defaultClipDuration || 30}s
          </strong>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Link
          href="/splitter"
          className="card hover-card group relative min-w-0 overflow-hidden p-6 transition"
        >
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-aqua/15 via-transparent to-transparent opacity-80" />
          <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <p className="eyebrow">Studio 01</p>
              <h2 className="text-2xl font-black">Reel Splitter</h2>
              <p className="muted mt-1 text-sm">
                Upload a video, paste a local path, or use YouTube to generate sequence reels one by one.
              </p>
            </div>
            <span className="shrink-0 rounded-xl bg-aqua px-4 py-2.5 text-center text-sm font-black text-slate-950 transition group-hover:scale-105">
              Launch
            </span>
          </div>
        </Link>

        <Link
          href="/downloader"
          className="card hover-card group relative min-w-0 overflow-hidden p-6 transition"
        >
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-gold/15 via-transparent to-transparent opacity-80" />
          <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <p className="eyebrow !text-gold">Studio 02</p>
              <h2 className="text-2xl font-black">Media Downloader</h2>
              <p className="muted mt-1 text-sm">
                Fetch YouTube, Instagram, or Facebook media info and download in MP4 or MP3.
              </p>
            </div>
            <span className="shrink-0 rounded-xl bg-gold px-4 py-2.5 text-center text-sm font-black text-slate-950 transition group-hover:scale-105">
              Launch
            </span>
          </div>
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card min-w-0 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-2xl font-black">Recent split jobs</h2>
            <Link href="/splitter" className="text-xs font-black text-aqua hover:underline">
              View all
            </Link>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            {jobs.length === 0 ? (
              <p className="muted rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-white/10">
                No split jobs yet.
              </p>
            ) : (
              jobs.slice(0, 5).map((job) => (
                <article
                  className="min-w-0 rounded-xl border border-slate-200 p-4 transition hover:border-aqua/40 dark:border-white/10"
                  key={job._id}
                >
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <strong className="min-w-0 flex-1 break-words">{job.title}</strong>
                    <span className="shrink-0 rounded-full bg-aqua/15 px-2.5 py-0.5 text-xs font-bold text-aqua">
                      {job.status}
                    </span>
                  </div>
                  <p className="muted mt-1 text-sm">
                    {job.sourceType} · {job.chunkDuration}s clips · {(job.clips || []).length} reels
                  </p>
                </article>
              ))
            )}
          </div>
        </section>

        <section className="card min-w-0 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-2xl font-black">Recent downloads</h2>
            <Link href="/downloader" className="text-xs font-black text-aqua hover:underline">
              View all
            </Link>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            {downloads.length === 0 ? (
              <p className="muted rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-white/10">
                No downloads yet.
              </p>
            ) : (
              downloads.slice(0, 5).map((item) => (
                <article
                  className="min-w-0 rounded-xl border border-slate-200 p-4 transition hover:border-gold/40 dark:border-white/10"
                  key={item._id}
                >
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <strong className="min-w-0 flex-1 truncate">{item.title || "Untitled download"}</strong>
                    <span className="shrink-0 rounded-full bg-aqua/15 px-2.5 py-0.5 text-xs font-bold text-aqua">
                      {item.status}
                    </span>
                  </div>
                  <p className="muted mt-1 text-sm">
                    {item.platform} · {item.format?.toUpperCase() || "MP4"} · {item.quality || "best"}
                  </p>
                </article>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
