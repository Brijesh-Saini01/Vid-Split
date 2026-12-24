import Link from "next/link";

export default function FallbackState({
  eyebrow = "Something went wrong",
  title,
  message,
  actionHref,
  actionLabel = "Try again",
  onRetry,
}) {
  return (
    <div className="glass-panel fade-slide grid place-items-center p-8 text-center">
      <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-aqua to-gold text-2xl font-black text-slate-950 pulse-soft">
        !
      </div>
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="section-title max-w-2xl">{title}</h1>
      <p className="muted mt-4 max-w-xl leading-8">{message}</p>
      {(actionHref || onRetry) && (
        <div className="mt-7">
          {actionHref ? (
            <Link className="btn btn-primary" href={actionHref}>{actionLabel}</Link>
          ) : (
            <button className="btn btn-primary" type="button" onClick={onRetry}>{actionLabel}</button>
          )}
        </div>
      )}
    </div>
  );
}
