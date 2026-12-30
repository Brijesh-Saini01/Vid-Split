import Link from "next/link";
import { Suspense } from "react";
import ResetPasswordForm from "../../../components/ResetPasswordForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Reset Password | VidSplit",
  description: "Set a new password for your VidSplit account.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function ResetFormFallback() {
  return (
    <div className="grid gap-4">
      <div className="skeleton h-8 w-48" />
      <div className="skeleton h-4 w-full" />
      <div className="skeleton h-12 w-full" />
      <div className="skeleton h-28 w-full" />
      <div className="skeleton h-12 w-full" />
    </div>
  );
}

export default function ResetPasswordTokenPage({ params }) {
  let rawToken = "";
  if (typeof params?.token === "string") {
    try {
      rawToken = decodeURIComponent(params.token).trim();
    } catch {
      rawToken = params.token.trim();
    }
  }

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
            <p className="eyebrow">Secure update</p>
            <h1 className="section-title">Create a new password</h1>
            <p className="muted mt-4 leading-7">
              Your new password is encrypted with bcrypt and all previous sessions are automatically revoked.
            </p>
          </div>
          <p className="muted mt-8 text-xs leading-5">
            For your security, reset links can only be used once and expire after 15 minutes.
          </p>
        </div>
        <div className="p-8 md:p-12">
          <Suspense fallback={<ResetFormFallback />}>
            <ResetPasswordForm initialToken={rawToken} />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
