"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { applyWebTheme, WEB_THEMES } from "../lib/themes";
import FallbackState from "./FallbackState";
import SkeletonCard from "./SkeletonCard";

const PROFILE_TABS = [
  { id: "account", label: "Account Info" },
  { id: "preferences", label: "Preferences & Theme" },
  { id: "security", label: "Security" },
];

const DURATION_PRESETS = [15, 30, 45, 60];
const SOURCE_OPTIONS = [
  { id: "upload", label: "Upload file" },
  { id: "local", label: "Local PC path" },
  { id: "youtube", label: "YouTube URL" },
];
const QUALITY_OPTIONS = ["best", "1080p", "720p", "480p"];

function getInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfileClient() {
  const [user, setUser] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [downloads, setDownloads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("account");

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    bio: "",
    location: "",
    socialHandle: "",
    defaultClipDuration: 30,
    preferredSourceType: "upload",
    preferredQuality: "best",
    autoPlaySequence: false,
    preferredTheme: "dark",
  });

  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPasswords, setShowPasswords] = useState(false);

  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const syncFormFromUser = (u) => {
    setForm({
      name: u.name || "",
      email: u.email || "",
      phone: u.phone || "",
      bio: u.bio || "",
      location: u.location || "",
      socialHandle: u.socialHandle || "",
      defaultClipDuration: u.settings?.defaultClipDuration ?? 30,
      preferredSourceType: u.settings?.preferredSourceType || "upload",
      preferredQuality: u.settings?.preferredQuality || "best",
      autoPlaySequence: Boolean(u.settings?.autoPlaySequence),
      preferredTheme: u.settings?.preferredTheme || localStorage.getItem("vidsplit-theme") || "dark",
    });
  };

  useEffect(() => {
    async function loadProfile() {
      try {
        const [userRes, jobsRes, historyRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store", credentials: "include" }),
          fetch("/api/video-jobs", { cache: "no-store", credentials: "include" }),
          fetch("/api/history", { cache: "no-store", credentials: "include" }),
        ]);

        if (userRes.ok) {
          const userData = await userRes.json();
          setUser(userData.user);
          if (userData.user) syncFormFromUser(userData.user);
        }

        if (jobsRes.ok) {
          const jobsData = await jobsRes.json();
          setJobs(jobsData.jobs || []);
        }

        if (historyRes.ok) {
          const historyData = await historyRes.json();
          setDownloads(historyData.downloads || []);
        }
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
  }, []);

  const totalReels = useMemo(
    () => jobs.reduce((sum, job) => sum + (Array.isArray(job.clips) ? job.clips.length : 0), 0),
    [jobs]
  );

  const saveProfileUpdate = async (payload, successFallback = "Profile updated") => {
    setError("");
    setStatus("");
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Could not update profile.");
        return false;
      }

      if (data.user) {
        setUser(data.user);
        syncFormFromUser(data.user);
      }
      if (payload?.settings?.preferredTheme) {
        applyWebTheme(payload.settings.preferredTheme);
      }
      window.dispatchEvent(new Event("vidsplit-user-updated"));
      setStatus(data.message || successFallback);
      return true;
    } catch {
      setError("Could not reach server to update profile.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAccountSave = async (event) => {
    event.preventDefault();
    await saveProfileUpdate(
      {
        name: form.name,
        email: form.email,
        phone: form.phone,
        bio: form.bio,
        location: form.location,
        socialHandle: form.socialHandle,
      },
      "Account details updated."
    );
  };

  const handlePreferencesSave = async (event) => {
    event.preventDefault();
    await saveProfileUpdate(
      {
        settings: {
          defaultClipDuration: Number(form.defaultClipDuration || 30),
          preferredSourceType: form.preferredSourceType,
          preferredQuality: form.preferredQuality,
          autoPlaySequence: Boolean(form.autoPlaySequence),
          preferredTheme: form.preferredTheme,
        },
      },
      "Creator preferences and theme saved."
    );
  };

  const handlePasswordSave = async (event) => {
    event.preventDefault();
    setError("");
    setStatus("");

    if ((user?.hasPassword !== false && !passwords.currentPassword) || !passwords.newPassword) {
      setError(
        user?.hasPassword !== false
          ? "Enter both your current password and a new password."
          : "Enter a new password."
      );
      return;
    }
    if (passwords.newPassword.length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    const ok = await saveProfileUpdate(
      {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      },
      "Password updated successfully."
    );
    if (ok) {
      setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
    }
  };

  if (loading) {
    return (
      <div className="grid gap-6 md:grid-cols-2">
        <SkeletonCard rows={4} />
        <SkeletonCard rows={4} />
      </div>
    );
  }

  if (!user) {
    return (
      <FallbackState
        eyebrow="Login required"
        title="Sign in to view and edit your profile."
        message="Update your creator details, default clip duration, theme, and password from your profile."
        actionHref="/login?next=/profile"
        actionLabel="Login"
      />
    );
  }

  return (
    <div className="grid gap-6">
      <section className="glass-panel relative min-w-0 overflow-hidden p-5 sm:p-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(var(--vs-accent-rgb),0.22),transparent_38%),radial-gradient(circle_at_88%_15%,rgba(var(--vs-gold-rgb),0.18),transparent_35%)]" />
        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
            <div className="grid h-20 w-20 shrink-0 place-items-center rounded-3xl bg-gradient-to-br from-aqua to-gold text-2xl font-black text-slate-950 shadow-soft">
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-aqua/20 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-aqua">
                  {user.role || "Creator"}
                </span>
                {user.socialHandle && (
                  <span className="rounded-full border border-slate-300/60 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:border-white/15 dark:text-slate-300">
                    {user.socialHandle}
                  </span>
                )}
                {user.location && (
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {user.location}
                  </span>
                )}
              </div>
              <h1 className="mt-2 break-words text-2xl font-black sm:text-3xl">{user.name}</h1>
              <p className="muted break-all text-sm">{user.email}</p>
              {user.bio ? (
                <p className="mt-2 max-w-2xl break-words text-sm text-slate-700 dark:text-slate-200">
                  {user.bio}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 dark:border-white/10 dark:bg-slate-950/60">
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Splits</p>
              <strong className="text-xl font-black text-aqua">{jobs.length}</strong>
            </div>
            <div className="rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 dark:border-white/10 dark:bg-slate-950/60">
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Reels</p>
              <strong className="text-xl font-black text-gold">{totalReels}</strong>
            </div>
            <div className="rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 dark:border-white/10 dark:bg-slate-950/60">
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Downloads</p>
              <strong className="text-xl font-black text-aqua">{downloads.length}</strong>
            </div>
            <div className="rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 dark:border-white/10 dark:bg-slate-950/60">
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Clip Size</p>
              <strong className="text-xl font-black text-gold">
                {user.settings?.defaultClipDuration || 30}s
              </strong>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
        <section className="card min-w-0 p-5 sm:p-6">
          <div className="mb-6 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 dark:border-white/10 dark:bg-white/5">
            {PROFILE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setError("");
                  setStatus("");
                }}
                className={`flex-1 rounded-xl px-3 py-2.5 text-xs font-black transition sm:text-sm ${
                  activeTab === tab.id
                    ? "bg-aqua text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && <p className="danger-message mb-4 break-words">{error}</p>}
          {status && <p className="success-message mb-4 break-words">{status}</p>}

          {activeTab === "account" && (
            <form className="flex min-w-0 flex-col gap-4" onSubmit={handleAccountSave}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-bold">
                  Full name
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Your full name"
                    required
                  />
                </label>

                <label className="grid gap-1.5 text-sm font-bold">
                  Email address
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@example.com"
                    required
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-bold">
                  Phone number
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                  />
                </label>

                <label className="grid gap-1.5 text-sm font-bold">
                  Social handle
                  <input
                    value={form.socialHandle}
                    onChange={(e) => setForm({ ...form, socialHandle: e.target.value })}
                    placeholder="@yourchannel"
                  />
                </label>
              </div>

              <label className="grid gap-1.5 text-sm font-bold">
                Location
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="City, Country"
                />
              </label>

              <label className="grid gap-1.5 text-sm font-bold">
                <span className="flex items-center justify-between">
                  <span>Creator bio</span>
                  <span className="text-xs font-semibold text-slate-400">{form.bio.length}/280</span>
                </span>
                <textarea
                  maxLength={280}
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                  placeholder="Tell people what kind of reels and videos you create..."
                  className="!min-h-24"
                />
              </label>

              <button className="btn btn-primary w-full sm:w-auto" type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save account details"}
              </button>
            </form>
          )}

          {activeTab === "preferences" && (
            <form className="flex min-w-0 flex-col gap-5" onSubmit={handlePreferencesSave}>
              <div className="grid gap-2">
                <span className="text-sm font-bold">Default clip duration (seconds)</span>
                <div className="flex flex-wrap gap-2">
                  {DURATION_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setForm({ ...form, defaultClipDuration: sec })}
                      className={`rounded-xl border px-4 py-2 text-xs font-black transition ${
                        Number(form.defaultClipDuration) === sec
                          ? "border-aqua bg-aqua text-slate-950"
                          : "border-slate-200 bg-slate-50 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={form.defaultClipDuration}
                    onChange={(e) => setForm({ ...form, defaultClipDuration: Number(e.target.value) })}
                    className="!w-28 !py-2 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-bold">
                  Preferred split source
                  <select
                    value={form.preferredSourceType}
                    onChange={(e) => setForm({ ...form, preferredSourceType: e.target.value })}
                  >
                    {SOURCE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5 text-sm font-bold">
                  Preferred download quality
                  <select
                    value={form.preferredQuality}
                    onChange={(e) => setForm({ ...form, preferredQuality: e.target.value })}
                  >
                    {QUALITY_OPTIONS.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 dark:border-white/10">
                <div className="min-w-0">
                  <span className="block text-sm font-bold">Auto-play next reel in sequence</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Automatically advance to the next reel after playback finishes
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={form.autoPlaySequence}
                  onChange={(e) => setForm({ ...form, autoPlaySequence: e.target.checked })}
                  className="!h-5 !w-5 shrink-0 !p-0 accent-aqua"
                />
              </label>

              <div className="grid gap-2">
                <span className="text-sm font-bold">Workspace Theme</span>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {WEB_THEMES.map((item) => {
                    const selected = form.preferredTheme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setForm({ ...form, preferredTheme: item.id });
                          applyWebTheme(item.id);
                        }}
                        className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                          selected
                            ? "border-aqua bg-aqua/15 ring-1 ring-aqua/40"
                            : "border-slate-200 hover:border-aqua/40 dark:border-white/10"
                        }`}
                      >
                        <span
                          className="h-6 w-6 shrink-0 rounded-full border border-white/30"
                          style={{
                            background: `linear-gradient(135deg, ${item.bgSwatch} 45%, ${item.swatch} 55%)`,
                          }}
                        />
                        <span className="min-w-0 truncate text-xs font-black">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button className="btn btn-primary w-full sm:w-auto" type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save preferences"}
              </button>
            </form>
          )}

          {activeTab === "security" && (
            <form className="flex min-w-0 flex-col gap-4" onSubmit={handlePasswordSave}>
              {user?.hasPassword !== false && (
                <label className="grid gap-1.5 text-sm font-bold">
                  Current password
                  <input
                    type={showPasswords ? "text" : "password"}
                    value={passwords.currentPassword}
                    onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
                    placeholder="Enter current password"
                  />
                </label>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-bold">
                  New password
                  <input
                    type={showPasswords ? "text" : "password"}
                    value={passwords.newPassword}
                    onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                    placeholder="Min 6 characters"
                  />
                </label>

                <label className="grid gap-1.5 text-sm font-bold">
                  Confirm new password
                  <input
                    type={showPasswords ? "text" : "password"}
                    value={passwords.confirmPassword}
                    onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })}
                    placeholder="Repeat new password"
                  />
                </label>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={showPasswords}
                  onChange={(e) => setShowPasswords(e.target.checked)}
                  className="!h-4 !w-4 !p-0 accent-aqua"
                />
                Show passwords
              </label>

              <button className="btn btn-primary w-full sm:w-auto" type="submit" disabled={saving}>
                {saving ? "Updating..." : "Update password"}
              </button>
            </form>
          )}
        </section>

        <aside className="flex min-w-0 flex-col gap-5">
          <section className="card min-w-0 p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">Quick actions</p>
                <h2 className="text-xl font-black">Creator shortcuts</h2>
              </div>
            </div>
            <div className="grid gap-2.5">
              <Link className="btn btn-primary w-full" href="/dashboard">
                Open Dashboard
              </Link>
              <Link className="btn btn-soft w-full" href="/splitter">
                Open Split Studio
              </Link>
              <Link className="btn btn-soft w-full" href="/downloader">
                Open Download Studio
              </Link>
            </div>
          </section>

          <section className="card min-w-0 p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-xl font-black">Recent split jobs</h2>
              <Link href="/splitter" className="text-xs font-black text-aqua hover:underline">
                View all
              </Link>
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              {jobs.length === 0 ? (
                <p className="muted rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm dark:border-white/10">
                  No video jobs saved yet.
                </p>
              ) : (
                jobs.slice(0, 4).map((job) => (
                  <article
                    className="min-w-0 rounded-xl border border-slate-200 p-3.5 dark:border-white/10"
                    key={job._id}
                  >
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <strong className="min-w-0 flex-1 break-words text-sm">{job.title}</strong>
                      <span className="shrink-0 rounded-full bg-aqua/15 px-2 py-0.5 text-[11px] font-bold text-aqua">
                        {job.status}
                      </span>
                    </div>
                    <p className="muted mt-1 text-xs">
                      {job.sourceType} · {job.chunkDuration}s · {(job.clips || []).length} reels
                    </p>
                  </article>
                ))
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
