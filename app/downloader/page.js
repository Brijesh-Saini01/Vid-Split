import DownloaderClient from "../../components/DownloaderClient";
import SectionHeader from "../../components/SectionHeader";

export default function DownloaderPage() {
  return (
    <main className="page-offset">
      <section className="hero-bg py-16">
        <div className="container-shell">
          <SectionHeader
            eyebrow="Video Downloader"
            title="Download videos with metadata, quality, and history"
            text="Fetch title, thumbnail, duration, and quality options before downloading MP4 or MP3. Downloads are protected by JWT and saved to MongoDB history."
          />
          <DownloaderClient />
        </div>
      </section>
    </main>
  );
}
