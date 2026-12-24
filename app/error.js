"use client";

import FallbackState from "../components/FallbackState";

export default function ErrorPage({ error, reset }) {
  return (
    <main className="hero-bg page-offset min-h-screen py-16">
      <div className="container-shell">
        <FallbackState
          eyebrow="App error"
          title="VidSplit hit a temporary render issue."
          message={error?.message || "Nothing is broken permanently. Retry the page and the app will recover cleanly."}
          onRetry={reset}
          actionLabel="Retry"
        />
      </div>
    </main>
  );
}
