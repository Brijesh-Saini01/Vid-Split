import SectionHeader from "../../components/SectionHeader";
import SplitterClient from "../../components/SplitterClient";

export default function SplitterPage() {
  return (
    <main className="page-offset">
      <section className="py-16">
        <div className="container-shell">
          <SectionHeader
            eyebrow="VidSplit Workspace"
            title="Save video split jobs and clip history"
            text="This page is wired to protected JWT APIs. Register or login, then save jobs to MongoDB Atlas."
          />
          <SplitterClient />
        </div>
      </section>
    </main>
  );
}
