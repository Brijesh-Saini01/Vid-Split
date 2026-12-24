import ContactForm from "../../components/ContactForm";
import { supportEmail } from "../../lib/siteData";

export const metadata = {
  title: "Contact Us | VidSplit",
  description: "Send a message to VidSplit support through our contact form.",
};

function MailIcon({ className = "h-5 w-5" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

export default function ContactPage() {
  return (
    <main className="hero-bg page-offset min-h-screen">
      <section className="py-12 sm:py-16" aria-labelledby="contact-us-heading">
        <div className="container-shell">
          <div className="glass-panel fade-slide relative mb-8 overflow-hidden p-6 sm:p-10">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(var(--vs-accent-rgb),0.18),transparent_36%),radial-gradient(circle_at_88%_18%,rgba(var(--vs-gold-rgb),0.15),transparent_32%)]" />
            <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-2xl min-w-0">
                <p className="eyebrow">Support &amp; Inquiries</p>
                <h1 id="contact-us-heading" className="section-title">
                  Contact Us
                </h1>
                <p className="muted mt-3 text-base leading-7 sm:text-lg">
                  We&apos;d love to hear from you. Fill out the form below and your message will
                  be sent directly to our support inbox.
                </p>
              </div>

              <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-aqua/30 bg-white/80 p-4 shadow-soft dark:bg-slate-950/70 lg:max-w-sm">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-aqua/15 text-aqua">
                  <MailIcon className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <span className="block text-xs font-black uppercase tracking-[0.15em] text-aqua">
                    Support Inbox
                  </span>
                  <span className="mt-0.5 block break-all text-base font-black text-slate-950 dark:text-white">
                    {supportEmail}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
            <ContactForm />

            <aside aria-label="Contact Information" className="grid min-w-0 gap-4">
              <section
                aria-labelledby="contact-info-heading"
                className="card hover-card fade-slide min-w-0 p-6"
              >
                <p className="eyebrow">Get In Touch</p>
                <h2 id="contact-info-heading" className="text-xl font-black sm:text-2xl">
                  Contact Information
                </h2>
                <p className="muted mt-1 text-sm leading-6">
                  Messages submitted through the form are delivered automatically to our support inbox.
                </p>

                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/5">
                  <div className="flex items-start gap-3.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-aqua/15 text-aqua">
                      <MailIcon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs font-black uppercase tracking-wider text-aqua">
                        Email Support
                      </h3>
                      <p className="mt-1 break-all text-base font-extrabold text-slate-950 dark:text-white">
                        {supportEmail}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <div className="card hover-card min-w-0 p-5">
                <h3 className="font-black">Backend Delivery &amp; Storage</h3>
                <p className="muted mt-1 text-sm leading-6">
                  Submitted messages are emailed via the VidSplit contact API and recorded in the ContactMessage collection.
                </p>
              </div>

              <iframe
                className="h-72 w-full rounded-2xl border border-slate-200 shadow-soft dark:border-white/10"
                title="VidSplit location map"
                src="https://www.google.com/maps?q=New%20Delhi%20India&output=embed"
                loading="lazy"
              />
            </aside>
          </div>
        </div>
      </section>
    </main>
  );
}
