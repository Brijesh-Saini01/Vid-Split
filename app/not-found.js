import FallbackState from "../components/FallbackState";

export default function NotFound() {
  return (
    <main className="hero-bg page-offset min-h-screen py-16">
      <div className="container-shell">
        <FallbackState
          eyebrow="404"
          title="This page drifted out of frame."
          message="The page you opened does not exist, but VidSplit is still ready. Head back to the studio and keep moving."
          actionHref="/"
          actionLabel="Back to home"
        />
      </div>
    </main>
  );
}
