import Link from "next/link";
import ForgotPasswordForm from "../../components/ForgotPasswordForm";

export const metadata = {
  title: "Forgot Password | VidSplit",
  description: "Request a secure password reset link for your VidSplit account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <main className="page-offset hero-bg grid min-h-screen place-items-center py-16">
      <section className="container-shell grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft md:grid-cols-[0.9fr_1fr] dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-col justify-between bg-gradient-to-br from-aqua/20 to-gold/20 p-8 md:p-12">
          <div>
            <Link href="/" className="mb-8 inline-flex items-center gap-3 font-black">
              <img
                src="/logo.png"
                alt="VidSplit logo"
                className="h-11 w-11 shrink-0 rounded-full object-cover shadow-soft"
              />
              <span className="text-lg leading-tight">
                Vid<span className="text-aqua">Split</span>
              </span>
            </Link>
            <p className="eyebrow">Account recovery</p>
            <h1 className="section-title">Forgot your password?</h1>
            <p className="muted mt-4 leading-7">
              No worries. We will email you a one-time secure link that expires in 15 minutes so you can get back to splitting videos.
            </p>
          </div>
          <ul className="mt-8 space-y-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <li className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-aqua" aria-hidden="true" />
              Cryptographically secure one-time link
            </li>
            <li className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-aqua" aria-hidden="true" />
              Automatically expires after 15 minutes
            </li>
            <li className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-aqua" aria-hidden="true" />
              Existing sessions are signed out on reset
            </li>
          </ul>
        </div>
        <div className="p-8 md:p-12">
          <ForgotPasswordForm />
        </div>
      </section>
    </main>
  );
}
