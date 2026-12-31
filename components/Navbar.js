"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { applyWebTheme, WEB_THEMES } from "../lib/themes";
import { trackLogout } from "../lib/analytics";

const guestLinks = [
  { href: "/", label: "Home" },
  { href: "/splitter", label: "Splitter" },
  { href: "/downloader", label: "Downloader" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/contact", label: "Contact" },
];

const authLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/splitter", label: "Splitter" },
  { href: "/downloader", label: "Downloader" },
  { href: "/contact", label: "Contact" },
];

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [activeTheme, setActiveTheme] = useState("dark");
  const [user, setUser] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);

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

      const data = await res.json();
      setUser(data.user || null);
    } catch {
      setUser(null);
    } finally {
      setAuthLoaded(true);
    }
  };

  useEffect(() => {
    loadUser();
    const handleUserUpdated = () => loadUser();
    window.addEventListener("vidsplit-user-updated", handleUserUpdated);
    return () => window.removeEventListener("vidsplit-user-updated", handleUserUpdated);
  }, [pathname]);

  useEffect(() => {
    const saved = localStorage.getItem("vidsplit-theme") || "dark";
    setActiveTheme(saved);
  }, []);

  const logout = async () => {
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        trackLogout();
      }
    } finally {
      setUser(null);
      setOpen(false);
      router.push("/login");
      router.refresh();
    }
  };

  const selectTheme = (themeId) => {
    const applied = applyWebTheme(themeId);
    setActiveTheme(applied.id);
    setThemeMenuOpen(false);
  };

  const navLinks = authLoaded && user ? authLinks : guestLinks;
  const currentThemeObj = WEB_THEMES.find((item) => item.id === activeTheme) || WEB_THEMES[1];

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/80">
      <nav className="container-shell flex min-h-20 items-center justify-between gap-4">
        <Link
          href={authLoaded && user ? "/dashboard" : "/"}
          className="flex items-center gap-3 font-black"
          onClick={() => setOpen(false)}
        >
          <img
            src="/logo.png"
            alt="VidSplit logo"
            className="h-11 w-11 shrink-0 rounded-full object-cover shadow-soft"
          />
          <span className="leading-tight">
            Vid
            <span className="block text-aqua">Split</span>
          </span>
        </Link>

        <button
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-slate-200 lg:hidden dark:border-white/10"
          type="button"
          onClick={() => setOpen(!open)}
          aria-label="Toggle navigation"
          aria-expanded={open}
        >
          <span className="h-0.5 w-5 bg-current" />
          <span className="h-0.5 w-5 bg-current" />
          <span className="h-0.5 w-5 bg-current" />
        </button>

        <div
          className={`${
            open ? "flex flex-col" : "hidden"
          } absolute left-4 right-4 top-24 max-h-[calc(100vh-6.5rem)] gap-2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-soft lg:static lg:flex lg:max-h-none lg:flex-row lg:items-center lg:overflow-visible lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none dark:border-white/10 dark:bg-slate-900 lg:dark:bg-transparent`}
        >
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className={`rounded-xl px-3.5 py-2 text-center text-sm font-bold transition hover:bg-slate-100 dark:hover:bg-white/10 ${
                pathname === link.href
                  ? "bg-aqua/15 text-aqua ring-1 ring-aqua/30"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {link.label}
            </Link>
          ))}

          <div className="relative">
            <button
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 lg:w-auto dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10"
              type="button"
              onClick={() => setThemeMenuOpen((prev) => !prev)}
            >
              <span
                className="h-3.5 w-3.5 rounded-full ring-2 ring-white/40"
                style={{ backgroundColor: currentThemeObj.swatch }}
              />
              <span>{currentThemeObj.label}</span>
            </button>

            {themeMenuOpen && (
              <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-soft lg:absolute lg:right-0 lg:top-12 lg:w-56 dark:border-white/15 dark:bg-slate-900">
                {WEB_THEMES.map((item) => {
                  const selected = item.id === activeTheme;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTheme(item.id)}
                      className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition ${
                        selected
                          ? "bg-aqua/15 text-aqua ring-1 ring-aqua/40"
                          : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-white/30"
                        style={{
                          background: `linear-gradient(135deg, ${item.bgSwatch} 45%, ${item.swatch} 55%)`,
                        }}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!authLoaded && (
            <span className="rounded-lg px-4 py-2 text-center text-sm font-bold text-slate-400">
              Checking...
            </span>
          )}
          {authLoaded && user && (
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <Link
                href="/profile"
                onClick={() => setOpen(false)}
                className="truncate rounded-xl bg-slate-100 px-4 py-2 text-center text-sm font-bold text-slate-700 dark:bg-white/10 dark:text-white"
              >
                {user.name || "Profile"}
              </Link>
              <button className="btn btn-primary" type="button" onClick={logout}>
                Logout
              </button>
            </div>
          )}
          {authLoaded && !user && (
            <>
              <Link href="/login" className="btn btn-soft" onClick={() => setOpen(false)}>
                Login
              </Link>
              <Link href="/register" className="btn btn-primary" onClick={() => setOpen(false)}>
                Register
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
