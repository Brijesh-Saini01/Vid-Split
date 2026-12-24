"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function HomeAuthRedirect() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store", credentials: "include" })
      .then((res) => (res.ok ? res.json() : { user: null }))
      .then((data) => {
        if (!active) return;
        if (data?.user) {
          router.replace("/dashboard");
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  if (!checking) return null;

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/85 backdrop-blur-md">
      <div className="grid place-items-center gap-3 text-white">
        <span className="h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-aqua" />
        <p className="text-sm font-bold text-slate-300">Loading workspace...</p>
      </div>
    </div>
  );
}
