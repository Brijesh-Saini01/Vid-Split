const items = [
  ["JWT authentication", "Login and registration issue signed tokens stored in HTTP-only cookies."],
  ["Password hashing", "User passwords are hashed with bcrypt before they are stored in MongoDB."],
  ["Protected history", "Video jobs and clips are scoped to the authenticated user."],
  ["Database structure", "Models are separated for users, contact messages, video jobs, and clips."],
  ["Production readiness", "Use HTTPS, strong JWT secrets, rate limiting, upload scanning, and provider-safe storage before launch."],
];

export default function SecurityPage() {
  return (
    <main className="page-offset">
      <section className="hero-bg py-16">
        <div className="container-shell grid items-center gap-8 lg:grid-cols-[1fr_0.8fr]">
          <div>
            <p className="eyebrow">Security</p>
            <h1 className="section-title">Secure foundation for VidSplit backend growth.</h1>
            <p className="muted mt-4 text-lg leading-8">The API structure protects account access and user-specific video history.</p>
          </div>
          <div className="card grid min-h-56 place-items-center bg-gradient-to-br from-aqua/20 to-gold/20 p-8 text-center">
            <strong className="text-5xl">JWT</strong>
            <span className="muted">MongoDB + Mongoose ready</span>
          </div>
        </div>
      </section>
      <section className="py-16">
        <div className="container-shell grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map(([title, text]) => (
            <article className="card p-5" key={title}>
              <h2 className="text-xl font-black">{title}</h2>
              <p className="muted mt-2">{text}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
