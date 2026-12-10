export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-1/3 animate-pulse rounded bg-border" />
      <div className="h-32 animate-pulse rounded-[var(--radius-card)] bg-border" />
      <div className="h-32 animate-pulse rounded-[var(--radius-card)] bg-border" />
    </div>
  );
}
