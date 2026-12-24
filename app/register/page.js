import Link from "next/link";
import AuthForm from "../../components/AuthForm";

export default function RegisterPage() {
  return (
    <main className="page-offset hero-bg grid min-h-screen place-items-center py-16">
      <section className="container-shell grid overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft md:grid-cols-[0.9fr_1fr] dark:border-white/10 dark:bg-slate-900">
        <div className="bg-gradient-to-br from-aqua/20 to-gold/20 p-8 md:p-12">
          <p className="eyebrow">Create workspace</p>
          <h1 className="section-title">Register for VidSplit</h1>
          <p className="muted mt-4">Save settings like default clip duration and keep video history tied to your account.</p>
        </div>
        <div className="p-8 md:p-12">
          <AuthForm mode="register" />
          <p className="muted mt-5">
            Already have an account? <Link className="font-bold text-aqua" href="/login">Login</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
