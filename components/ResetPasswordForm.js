"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { getPasswordStrengthChecks, validatePasswordStrength } from "../lib/validators";
import { trackPasswordReset } from "../lib/analytics";

const TOKEN_FORMAT_REGEX = /^[a-f0-9]{64}$/i;

const SUCCESS_MESSAGE =
  "Your password has been changed successfully. You can now log in using your new password.";

const STRENGTH_RULES = [
  { key: "minLength", label: "At least 8 characters" },
  { key: "uppercase", label: "One uppercase letter (A-Z)" },
  { key: "lowercase", label: "One lowercase letter (a-z)" },
  { key: "number", label: "One number (0-9)" },
  { key: "special", label: "One special character (!@#$%...)" },
];

async function parseJsonSafely(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: "Unexpected response from server." };
  }
}

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
      <path
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
        className="opacity-90"
      />
    </svg>
  );
}

export default function ResetPasswordForm({ initialToken = "" }) {
  const searchParams = useSearchParams();
  const token = (initialToken || searchParams.get("token") || "").trim();
  const hasValidTokenFormat = TOKEN_FORMAT_REGEX.test(token);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [tokenRejected, setTokenRejected] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const checks = useMemo(() => getPasswordStrengthChecks(password), [password]);
  const passedCount = useMemo(
    () => STRENGTH_RULES.filter((rule) => checks[rule.key]).length,
    [checks]
  );
  const strengthPercent = (passedCount / STRENGTH_RULES.length) * 100;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const strengthLabel =
    passedCount <= 1 ? "Weak" : passedCount <= 3 ? "Fair" : passedCount === 4 ? "Good" : "Strong";
  const strengthBarColor =
    passedCount <= 1
      ? "bg-red-500"
      : passedCount <= 3
        ? "bg-amber-400"
        : passedCount === 4
          ? "bg-gold"
          : "bg-aqua";

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting || !hasValidTokenFormat) return;

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      setError(strength.error);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    setError("");
    setTokenRejected(false);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          token,
          password,
          confirmPassword,
        }),
      });

      const data = await parseJsonSafely(res);

      if (!res.ok || !data.success) {
        const message = data.message || "Could not reset your password. Please try again.";
        setError(message);
        if (res.status === 400 && /expired|invalid|token|link/i.test(message)) {
          setTokenRejected(true);
        }
        return;
      }

      trackPasswordReset();
      setIsSuccess(true);
      setPassword("");
      setConfirmPassword("");

      // Remove the token from the browser address bar after a successful reset.
      if (typeof window !== "undefined" && window.history?.replaceState) {
        window.history.replaceState({}, "", "/reset-password");
      }
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="fade-slide grid gap-5" role="status" aria-live="polite">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-aqua/15 text-aqua">
          <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <div>
          <h2 className="text-2xl font-black tracking-tight">Password updated</h2>
          <p className="success-message mt-4">{SUCCESS_MESSAGE}</p>
        </div>
        <Link className="btn btn-primary w-full" href="/login">
          Go to Login
        </Link>
      </div>
    );
  }

  if (!hasValidTokenFormat) {
    return (
      <div className="fade-slide grid gap-5" role="alert">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Invalid reset link</h2>
          <p className="danger-message mt-4">
            This password reset link is missing or malformed. Please request a new password reset link.
          </p>
        </div>
        <Link className="btn btn-primary w-full" href="/forgot-password">
          Request New Reset Link
        </Link>
        <Link className="text-center text-sm font-bold text-aqua transition hover:underline" href="/login">
          &larr; Back to Login
        </Link>
      </div>
    );
  }

  return (
    <form className="fade-slide grid gap-5" onSubmit={handleSubmit} noValidate>
      <div>
        <h2 className="text-2xl font-black tracking-tight">Set a new password</h2>
        <p className="muted mt-1.5 text-sm leading-6">
          Choose a strong password you have not used before on VidSplit.
        </p>
      </div>

      <label className="grid gap-2 text-sm font-bold" htmlFor="reset-password">
        <span>New Password</span>
        <div className="relative">
          <input
            id="reset-password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="new-password"
            placeholder="Create a strong password"
            disabled={isSubmitting}
            value={password}
            className="pr-20"
            onChange={(event) => {
              setPassword(event.target.value);
              if (error) setError("");
            }}
          />
          <button
            className="absolute right-2 top-2 rounded-md bg-slate-100 px-3 py-1.5 text-xs font-bold transition hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20"
            type="button"
            aria-label={showPassword ? "Hide new password" : "Show new password"}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((prev) => !prev)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </label>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/5">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="muted">Password strength</span>
          <span className={passedCount === 5 ? "text-aqua" : "text-slate-600 dark:text-slate-300"}>
            {password ? strengthLabel : "Required"}
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
          <div
            className={`h-full transition-all duration-300 ${strengthBarColor}`}
            style={{ width: `${strengthPercent}%` }}
          />
        </div>
        <ul className="mt-3 grid gap-1.5 text-xs">
          {STRENGTH_RULES.map((rule) => {
            const met = checks[rule.key];
            return (
              <li
                key={rule.key}
                className={`flex items-center gap-2 font-medium transition ${
                  met ? "text-emerald-600 dark:text-emerald-300" : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <span
                  className={`grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-black ${
                    met
                      ? "bg-aqua/20 text-emerald-700 dark:text-aqua"
                      : "bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-slate-400"
                  }`}
                  aria-hidden="true"
                >
                  {met ? "✓" : "•"}
                </span>
                <span>{rule.label}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <label className="grid gap-2 text-sm font-bold" htmlFor="reset-confirm-password">
        <span>Confirm Password</span>
        <div className="relative">
          <input
            id="reset-confirm-password"
            name="confirmPassword"
            type={showConfirmPassword ? "text" : "password"}
            required
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            disabled={isSubmitting}
            value={confirmPassword}
            className="pr-20"
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (error) setError("");
            }}
          />
          <button
            className="absolute right-2 top-2 rounded-md bg-slate-100 px-3 py-1.5 text-xs font-bold transition hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20"
            type="button"
            aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
            aria-pressed={showConfirmPassword}
            onClick={() => setShowConfirmPassword((prev) => !prev)}
          >
            {showConfirmPassword ? "Hide" : "Show"}
          </button>
        </div>
        {confirmPassword.length > 0 && (
          <span
            className={`text-xs font-semibold ${
              passwordsMatch ? "text-emerald-600 dark:text-emerald-300" : "text-red-500"
            }`}
          >
            {passwordsMatch ? "Passwords match." : "Passwords do not match."}
          </span>
        )}
      </label>

      <button className="btn btn-primary w-full gap-2" type="submit" disabled={isSubmitting}>
        {isSubmitting && <Spinner />}
        <span>{isSubmitting ? "Updating Password..." : "Reset Password"}</span>
      </button>

      {error && (
        <div className="danger-message space-y-2" role="alert">
          <p>{error}</p>
          {tokenRejected && (
            <Link className="inline-block text-xs font-bold underline" href="/forgot-password">
              Request a new reset link &rarr;
            </Link>
          )}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm dark:border-white/10">
        <Link className="font-bold text-aqua transition hover:underline" href="/login">
          &larr; Back to Login
        </Link>
        <Link className="muted font-semibold transition hover:text-aqua" href="/forgot-password">
          Resend link
        </Link>
      </div>
    </form>
  );
}
