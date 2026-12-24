import ProfileClient from "../../components/ProfileClient";

export const metadata = {
  title: "Profile | VidSplit",
  description: "Manage your VidSplit creator profile, preferences, theme, and security settings.",
};

export default function ProfilePage() {
  return (
    <main className="hero-bg page-offset min-h-screen">
      <section className="container-shell py-10 sm:py-14">
        <ProfileClient />
      </section>
    </main>
  );
}
