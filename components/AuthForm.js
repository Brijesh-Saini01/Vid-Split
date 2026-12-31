"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { trackLogin, trackSignUp } from "../lib/analytics";

async function parseJsonSafely(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: "Unexpected response from server." };
  }
}

function getSafeNextFromSearch(search) {
  try {
    const params = new URLSearchParams(search || "");
    const raw = (params.get("next") || "").trim();
    if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  } catch {
    // Ignore malformed query string
  }
  return "/dashboard";
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.05 3.02l3.31 2.57c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.41-.19-2.09H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.75 0 5.06-.91 6.75-2.46l-3.31-2.57c-.91.61-2.08.98-3.44.98-2.64 0-4.88-1.78-5.68-4.18H2.9v2.64A10 10 0 0 0 12 22z"
      />
      <path
        fill="#4A90E2"
        d="M6.32 13.77A5.99 5.99 0 0 1 6 12c0-.62.11-1.22.32-1.77V7.59H2.9A10 10 0 0 0 2 12c0 1.61.39 3.14.9 4.41l3.42-2.64z"
      />
      <path
        fill="#FBBC05"
        d="M12 6.05c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 3.02 14.74 2 12 2a10 10 0 0 0-9.1 5.59l3.42 2.64C7.12 7.83 9.36 6.05 12 6.05z"
      />
    </svg>
  );
}

export default function AuthForm({ mode }) {
  const router = useRouter();
  const isRegister = mode === "register";
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oauthRedirecting, setOauthRedirecting] = useState("");
  const [oauthStatus, setOauthStatus] = useState(null);
  const [setupProvider, setSetupProvider] = useState("");
  const [nextPath, setNextPath] = useState("/dashboard");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [values, setValues] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    defaultClipDuration: 30,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      setNextPath(getSafeNextFromSearch(window.location.search));
      const urlError = params.get("error");
      const urlSetup = params.get("oauthSetup");
      if (urlError) setError(urlError);
      if (urlSetup === "google") {
        setSetupProvider("google");
      }
    }

    fetch("/api/auth/oauth/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setOauthStatus(data);
      })
      .catch(() => {});
  }, []);

  const update = (event) => {
    setValues({ ...values, [event.target.name]: event.target.value });
    setError("");
    setStatus("");
  };

  const submit = async (event) => {
    event.preventDefault();
    if (isSubmitting || oauthRedirecting) return;

    setIsSubmitting(true);
    setStatus("Working...");
    setError("");
    setSetupProvider("");

    try {
      const res = await fetch(`/api/auth/${isRegister ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      });
      const data = await parseJsonSafely(res);

      if (!res.ok) {
        setStatus("");
        const message = data.message || "Authentication failed";
        setError(data.detail && res.status >= 500 ? `${message} (${data.detail})` : message);
        return;
      }

      if (isRegister) {
        trackSignUp("email");
      } else {
        trackLogin("email");
      }

      router.refresh();
      setStatus(data.message || "Success");
      window.location.href = nextPath;
    } catch {
      setStatus("");
      setError("Could not reach the server. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOAuthLogin = (provider) => {
    if (isSubmitting || oauthRedirecting) return;
    setError("");
    setSetupProvider("");
    setOauthRedirecting(provider);
    setStatus("Connecting to Google...");

    const targetUrl = `/api/auth/oauth/${provider}?next=${encodeURIComponent(nextPath)}`;
    window.location.href = targetUrl;
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {isRegister && (
        <>
          <label className="grid gap-2 font-bold">
            Full name
            <input
              name="name"
              required
              autoComplete="name"
              value={values.name}
              onChange={update}
              placeholder="Your name"
            />
          </label>
          <label className="grid gap-2 font-bold">
            Phone
            <input
              name="phone"
              type="tel"
              autoComplete="tel"
              value={values.phone}
              onChange={update}
              placeholder="+91 98765 43210"
            />
          </label>
          <label className="grid gap-2 font-bold">
            Default clip duration
            <input
              name="defaultClipDuration"
              type="number"
              min="1"
              step="1"
              required
              value={values.defaultClipDuration}
              onChange={update}
            />
          </label>
        </>
      )}
      <label className="grid gap-2 font-bold">
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          value={values.email}
          onChange={update}
          placeholder="you@example.com"
        />
      </label>
      <label className="grid gap-2 font-bold">
        Password
        <div className="relative">
          <input
            name="password"
            type={showPassword ? "text" : "password"}
            required
            minLength={isRegister ? 6 : undefined}
            autoComplete={isRegister ? "new-password" : "current-password"}
            value={values.password}
            onChange={update}
            placeholder="Enter password"
            className="pr-20"
          />
          <button
            className="absolute right-2 top-2 rounded-md bg-slate-100 px-3 py-1.5 text-sm dark:bg-white/10"
            type="button"
            onClick={() => setShowPassword(!showPassword)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </label>
      {!isRegister && (
        <div className="flex justify-end">
          <Link className="text-sm font-bold text-aqua transition hover:underline" href="/forgot-password">
            Forgot Password?
          </Link>
        </div>
      )}
      <button className="btn btn-primary" type="submit" disabled={isSubmitting || Boolean(oauthRedirecting)}>
        {isSubmitting ? "Please wait..." : isRegister ? "Create account" : "Login"}
      </button>

      <button
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-3 font-bold transition hover:border-aqua/50 hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:hover:bg-white/5"
        type="button"
        disabled={isSubmitting || Boolean(oauthRedirecting)}
        onClick={() => handleOAuthLogin("google")}
      >
        <GoogleIcon />
        <span>{oauthRedirecting === "google" ? "Redirecting..." : "Continue with Google"}</span>
      </button>

      {setupProvider === "google" && (
        <div className="rounded-lg border border-gold/40 bg-gold/10 p-3.5 text-xs leading-5 text-slate-700 dark:text-slate-200">
          <p className="font-black text-gold">Google OAuth Setup Required</p>
          <p className="mt-1">
            Add your GOOGLE_CLIENT_ID &amp; GOOGLE_CLIENT_SECRET to{" "}
            <code className="rounded bg-black/10 px-1 py-0.5 font-mono dark:bg-white/10">.env.local</code> and restart the server.
          </p>
          {oauthStatus?.callbackUrls?.google && (
            <p className="mt-1 break-all">
              Authorized Redirect URI:{" "}
              <code className="rounded bg-black/10 px-1 py-0.5 font-mono dark:bg-white/10">
                {oauthStatus.callbackUrls.google}
              </code>
            </p>
          )}
        </div>
      )}

      {error && <p className="field-error">{error}</p>}
      {status && !error && <p className="success-message">{status}</p>}
    </form>
  );
}
