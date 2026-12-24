export default function Toast({ type = "success", message, onClose }) {
  if (!message) return null;

  const tone =
    type === "error"
      ? "border-red-400/30 bg-red-500/90 text-white"
      : "border-aqua/30 bg-slate-950 text-white dark:bg-white dark:text-slate-950";

  return (
    <div className={`fade-slide fixed bottom-6 left-1/2 z-[70] flex w-[min(92vw,440px)] -translate-x-1/2 items-center justify-between gap-4 rounded-2xl border px-4 py-3 shadow-2xl ${tone}`}>
      <p className="text-sm font-bold">{message}</p>
      <button className="rounded-lg bg-white/15 px-2 py-1 text-xs font-black" type="button" onClick={onClose}>
        Close
      </button>
    </div>
  );
}
