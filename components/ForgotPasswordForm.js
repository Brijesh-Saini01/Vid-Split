"use client";

import Link from "next/link";
import { useState } from "react";

const EMAIL_REGEX = /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/;

const GENERIC_SUCCESS_MESSAGE =
  "If an account exists with this email address, you will receive a password reset link shortly.";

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

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      setSuccess("");
      return;
    }

    setIsSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await parseJsonSafely(res);

      if (!res.ok) {
        setError(data.message || "Could not process your request. Please try again.");
        return;
      }

      setSuccess(data.message || GENERIC_SUCCESS_MESSAGE);
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form className="fade-slide grid gap-5" onSubmit={handleSubmit} noValidate>
      <div>
        <h2 className="text-2xl font-black tracking-tight">Reset your password</h2>
        <p className="muted mt-1.5 text-sm leading-6">
          Enter the email address linked to your VidSplit account and we will send you a secure reset link.
        </p>
      </div>

      <label className="grid gap-2 text-sm font-bold" htmlFor="forgot-email">
        <span>Email address</span>
        <input
          id="forgot-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          disabled={isSubmitting}
          value={email}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "forgot-email-error" : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError("");
            if (success) setSuccess("");
          }}
        />
      </label>

      <button className="btn btn-primary w-full gap-2" type="submit" disabled={isSubmitting}>
        {isSubmitting && <Spinner />}
        <span>{isSubmitting ? "Sending Reset Link..." : "Send Reset Link"}</span>
      </button>

      {error && (
        <div id="forgot-email-error" className="danger-message" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="success-message space-y-1.5" role="status" aria-live="polite">
          <p>{success}</p>
          <p className="text-xs font-medium opacity-85">
            Be sure to check your spam or junk folder. Reset links expire in 15 minutes.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm dark:border-white/10">
        <Link className="font-bold text-aqua transition hover:underline" href="/login">
          &larr; Back to Login
        </Link>
        <Link className="muted font-semibold transition hover:text-aqua" href="/register">
          Create account
        </Link>
      </div>
    </form>
  );
}
