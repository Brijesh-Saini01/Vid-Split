"use client";

import { useEffect, useState } from "react";
import { applyWebTheme } from "../lib/themes";

export default function ThemeProvider({ children }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("vidsplit-theme") || "dark";
    applyWebTheme(saved);
    setReady(true);
  }, []);

  return (
    <>
      {!ready && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950 text-white">
          <div className="grid place-items-center gap-4">
            <img
              src="/logo.png"
              alt="VidSplit logo"
              className="h-16 w-16 animate-pulse rounded-full object-cover shadow-soft"
            />
            <strong>VidSplit</strong>
          </div>
        </div>
      )}
      {children}
    </>
  );
}
