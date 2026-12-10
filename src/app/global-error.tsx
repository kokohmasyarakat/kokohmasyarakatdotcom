"use client";

// Shown only when the root layout itself fails, so it cannot use translations.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="id">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "4rem 1rem" }}>
        <h1>Terjadi kesalahan / Something went wrong</h1>
        <button type="button" onClick={reset} style={{ marginTop: "1rem", padding: "0.75rem 1.25rem" }}>
          Coba lagi / Try again
        </button>
      </body>
    </html>
  );
}
