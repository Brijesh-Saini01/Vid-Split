const sections = [
  ["Data collection", "VidSplit stores user account data, contact messages, video job metadata, clip names, file paths, and user settings such as default clip duration."],
  ["Data protection", "Passwords are hashed before storage, authentication is handled with HTTP-only JWT cookies, and database access is centralized through Mongoose models."],
  ["Cookies", "VidSplit uses secure cookies for authentication and local storage for display preferences such as theme mode."],
  ["User rights", "Future account settings can expose export, correction, and deletion workflows for user data."],
  ["Contact", "Privacy questions can be sent to support@vidsplit.app."],
];

export default function PrivacyPage() {
  return (
    <main className="page-offset">
      <section className="container-shell grid gap-8 py-16 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <p className="eyebrow">Privacy Policy</p>
          <h1 className="section-title">Privacy for video creators and account data.</h1>
          <p className="muted mt-4 leading-8">This page documents the data model and secure direction for future VidSplit growth.</p>
        </div>
        <div className="grid gap-4">
          {sections.map(([title, text]) => (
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
