import DashboardClient from "../../components/DashboardClient";

export const metadata = {
  title: "Dashboard | VidSplit",
  description: "VidSplit dashboard for video split jobs, downloads, and creator history.",
};

export default function DashboardPage() {
  return (
    <main className="hero-bg page-offset min-h-screen py-16">
      <div className="container-shell">
        <DashboardClient />
      </div>
    </main>
  );
}
