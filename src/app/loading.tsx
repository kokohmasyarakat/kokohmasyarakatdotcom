export default function Loading() {
  // At least a screen tall: a short skeleton put the footer mid-screen, and it jumped away when the
  // page streamed in (a layout shift of about 0.15 on the home page).
  return (
    <div className="min-h-dvh space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-1/3 animate-pulse rounded bg-border" />
      <div className="h-32 animate-pulse rounded-[var(--radius-card)] bg-border" />
      <div className="h-32 animate-pulse rounded-[var(--radius-card)] bg-border" />
    </div>
  );
}
