import Link from "next/link";
import HomeAuthRedirect from "../components/HomeAuthRedirect";
import SectionHeader from "../components/SectionHeader";
import { features } from "../lib/siteData";

const studios = [
  {
    title: "Split Studio",
    description: "Upload, paste a local path, or prepare a YouTube split job without mixing it with downloader actions.",
    href: "/splitter",
    cta: "Open splitter",
    accent: "from-aqua/25 to-slate-950",
    stats: ["Sequence reels", "Clip estimates", "Split history"],
  },
  {
    title: "Download Studio",
    description: "Paste YouTube, Instagram, or Facebook links, preview metadata, choose format, and download locally.",
    href: "/downloader",
    cta: "Open downloader",
    accent: "from-gold/25 to-slate-950",
    stats: ["MP4 or MP3", "Quality options", "Download history"],
  },
];

const splitFlow = [
  ["01", "Choose source", "Upload a video, paste a local file path, or enter a YouTube URL."],
  ["02", "Set clip size", "Select duration, see estimated clips, and keep the layout stable while processing."],
  ["03", "Save split job", "Logged-in users save video split jobs and generated clip paths."],
];

const downloadFlow = [
  ["01", "Paste link", "Select YouTube, Instagram, or Facebook and validate the URL before processing."],
  ["02", "Preview media", "Show title, thumbnail, duration, quality, and format before download."],
  ["03", "Download locally", "Completed files save to download history and stay available from the tool."],
];

const stats = [
  ["Split", "Dedicated splitter page"],
  ["Download", "Dedicated downloader page"],
  ["History", "Dashboard keeps both separate"],
  ["Secure", "JWT and MongoDB ready"],
];

function FlowCard({ steps, title }) {
  return (
    <article className="glass-panel hover-card min-w-0 p-5 sm:p-6">
      <h3 className="text-xl font-black sm:text-2xl">{title}</h3>
      <div className="mt-6 grid gap-4">
        {steps.map(([step, label, text]) => (
          <div className="grid grid-cols-[3rem_minmax(0,1fr)] gap-4" key={step}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-slate-950 text-sm font-black text-aqua dark:bg-white dark:text-slate-950">
              {step}
            </span>
            <div className="min-w-0">
              <h4 className="font-black">{label}</h4>
              <p className="muted mt-1 text-sm leading-6">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

export default function HomePage() {
  return (
    <main>
      <HomeAuthRedirect />
      <section className="hero-bg page-offset relative overflow-hidden">
        <div className="animated-grid absolute inset-0" />
        <div className="container-shell relative grid min-h-[calc(100vh-6rem)] items-center gap-8 py-12 sm:gap-10 sm:py-16 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)]">
          <div className="fade-slide min-w-0">
            <div className="mb-5 inline-flex max-w-full rounded-full border border-aqua/20 bg-aqua/10 px-4 py-2 text-xs font-black text-aqua sm:text-sm">
              Premium creator workspace for split and download tools
            </div>
            <h1 className="max-w-4xl break-words text-3xl font-black leading-tight tracking-normal sm:text-5xl sm:leading-none md:text-7xl">
              Two focused video tools. One clean VidSplit dashboard.
            </h1>
            <p className="muted mt-5 max-w-2xl text-base leading-7 sm:mt-6 sm:text-lg sm:leading-8">
              The splitter, downloader, and history views now stay separate, stable, and easy to understand.
              No mixed panels, no collapsed cards, and no blank failure states.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/splitter" className="btn btn-primary w-full sm:w-auto">Split video</Link>
              <Link href="/downloader" className="btn btn-soft w-full sm:w-auto">Download video</Link>
              <Link href="/dashboard" className="btn btn-soft w-full sm:w-auto">View dashboard</Link>
            </div>
          </div>

          <div className="grid min-w-0 gap-4">
            {studios.map((studio) => (
              <Link
                href={studio.href}
                className={`hover-card min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br ${studio.accent} p-5 text-white shadow-soft`}
                key={studio.title}
              >
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row">
                  <div className="min-w-0">
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-aqua">Workspace</p>
                    <h2 className="mt-2 text-2xl font-black sm:text-3xl">{studio.title}</h2>
                    <p className="mt-3 max-w-md text-sm leading-6 text-slate-300">{studio.description}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-black text-slate-950">
                    {studio.cta}
                  </span>
                </div>
                <div className="mt-6 grid gap-2 sm:grid-cols-3">
                  {studio.stats.map((item) => (
                    <span className="rounded-xl bg-white/10 px-3 py-3 text-sm font-bold text-slate-200" key={item}>
                      {item}
                    </span>
                  ))}
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="container-shell">
          <SectionHeader
            eyebrow="Clear structure"
            title="Splitter and downloader do not fight each other"
            text="Each tool has its own page, own controls, and own history. The dashboard brings them together only after work is saved."
          />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {stats.map(([value, label]) => (
              <div className="card hover-card p-6 text-center" key={label}>
                <strong className="text-3xl font-black text-aqua">{value}</strong>
                <p className="muted mt-2 font-bold">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white py-20 dark:bg-slate-900/70">
        <div className="container-shell">
          <SectionHeader
            eyebrow="Workflows"
            title="Separate paths for separate jobs"
            text="The homepage now points users to the right workspace instead of mixing upload, download, and history in one confusing section."
          />
          <div className="grid gap-5 lg:grid-cols-2">
            <FlowCard title="Split flow" steps={splitFlow} />
            <FlowCard title="Download flow" steps={downloadFlow} />
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="container-shell grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <div className="card hover-card flex items-center gap-3 p-5" key={feature}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-aqua text-xs font-black text-slate-950">OK</span>
              <p className="font-bold">{feature}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="pb-20">
        <div className="container-shell glass-panel flex flex-col justify-between gap-6 bg-gradient-to-br from-aqua/15 to-gold/20 p-8 md:flex-row md:items-center">
          <div>
            <p className="eyebrow">Dashboard</p>
            <h2 className="section-title">Use one dashboard for both histories.</h2>
            <p className="muted mt-3">Split jobs and downloaded files stay organized without crowding the main pages.</p>
          </div>
          <Link href="/dashboard" className="btn btn-primary">Open dashboard</Link>
        </div>
      </section>
    </main>
  );
}
