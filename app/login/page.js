import Link from "next/link";
import AuthForm from "../../components/AuthForm";

export default function LoginPage() {
  return (
    <main className="page-offset hero-bg grid min-h-screen place-items-center py-16">
      <section className="container-shell grid overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft md:grid-cols-[0.9fr_1fr] dark:border-white/10 dark:bg-slate-900">
        <div className="bg-gradient-to-br from-aqua/20 to-gold/20 p-8 md:p-12">
          <p className="eyebrow">Secure access</p>
          <h1 className="section-title">Welcome back</h1>
          <p className="muted mt-4">Login to manage saved video jobs and generated clips.</p>
        </div>
        <div className="p-8 md:p-12">
          <AuthForm mode="login" />
          <p className="muted mt-5">
            New to VidSplit? <Link className="font-bold text-aqua" href="/register">Create an account</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
