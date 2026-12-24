export default function SectionHeader({ eyebrow, title, text, align = "center" }) {
  return (
    <div className={`mb-10 max-w-3xl ${align === "center" ? "mx-auto text-center" : ""}`}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="section-title">{title}</h2>
      {text && <p className="muted mt-4 text-lg leading-8">{text}</p>}
    </div>
  );
}
