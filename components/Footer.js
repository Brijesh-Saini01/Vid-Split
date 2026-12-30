"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supportEmail } from "../lib/siteData";

const APP_ROUTES = ["/dashboard", "/splitter", "/downloader", "/profile"];

export default function Footer() {
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store", credentials: "include" })
      .then((res) => (res.ok ? res.json() : { user: null }))
      .then((data) => {
        if (active) setUser(data?.user || null);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  if ((authLoaded && user) || (!authLoaded && APP_ROUTES.includes(pathname))) {
    return null;
  }

  return (
    <footer className="border-t border-slate-200 bg-white py-12 dark:border-white/10 dark:bg-slate-900/90">
      <div className="container-shell grid gap-8 sm:grid-cols-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1fr)]">
        <div>
          <Link href="/" className="mb-4 flex items-center gap-3 font-black">
            <img
              src="/logo.png"
              alt="VidSplit logo"
              className="h-11 w-11 shrink-0 rounded-full object-cover shadow-soft"
            />
            <span>
              Vid<span className="block text-aqua">Split</span>
            </span>
          </Link>
          <p className="muted max-w-sm">
            A scalable reel generator and video splitting workspace prepared for secure MongoDB integration.
          </p>
        </div>
        <div className="grid gap-2">
          <h3 className="font-black">Product</h3>
          <Link href="/">Home</Link>
          <Link href="/splitter">Splitter</Link>
          <Link href="/downloader">Downloader</Link>
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/contact">Contact</Link>
        </div>
        <div className="grid gap-2">
          <h3 className="font-black">Account</h3>
          <Link href="/login">Login</Link>
          <Link href="/register">Register</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/security">Security</Link>
        </div>
        <div>
          <h3 className="font-black">Support</h3>
          <p className="muted mt-3 break-all">{supportEmail}</p>
          <p className="muted">Prepared for Node, MongoDB, and JWT workflows.</p>
        </div>
      </div>
      <div className="container-shell mt-8 border-t border-slate-200 pt-5 text-sm text-slate-500 dark:border-white/10">
        © {new Date().getFullYear()} VidSplit. All rights reserved.
      </div>
    </footer>
  );
}
