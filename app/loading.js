export default function Loading() {
  return (
    <main className="hero-bg page-offset min-h-screen py-16">
      <div className="container-shell grid gap-6">
        <div className="glass-panel grid min-h-[360px] place-items-center p-8 text-center">
          <div>
            <div className="mx-auto mb-6 h-16 w-16 rounded-3xl bg-gradient-to-br from-aqua to-gold pulse-soft" />
            <p className="eyebrow">Loading VidSplit</p>
            <h1 className="section-title">Preparing your creator workspace.</h1>
            <p className="muted mt-4">Fetching interface pieces and keeping the layout stable.</p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="skeleton h-40" />
          <div className="skeleton h-40" />
          <div className="skeleton h-40" />
        </div>
      </div>
    </main>
  );
}
