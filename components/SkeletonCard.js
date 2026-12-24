export default function SkeletonCard({ rows = 3 }) {
  return (
    <div className="card grid gap-4 p-5">
      <div className="skeleton h-36" />
      {Array.from({ length: rows }).map((_, index) => (
        <div className={`skeleton h-4 ${index === rows - 1 ? "w-2/3" : "w-full"}`} key={index} />
      ))}
    </div>
  );
}
