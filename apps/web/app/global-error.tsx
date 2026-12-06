"use client";

// Last resort when the root layout itself fails: no app styles, fonts or theme are available,
// so this page is self-contained and follows the OS colour scheme.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error && "digest" in error
      ? (error as Error & { digest?: string }).digest
      : null;
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          background: "Canvas",
          color: "CanvasText",
          colorScheme: "light dark",
        }}
      >
        <title>Something went wrong · EzGro BusinessOS</title>
        <main style={{ maxWidth: 440, padding: 24, textAlign: "center" }}>
          <p
            style={{
              fontSize: 64,
              fontWeight: 800,
              margin: 0,
              background: "linear-gradient(135deg, #ff7a1a, #f43f5e)",
              WebkitBackgroundClip: "text",
              color: "transparent",
            }}
          >
            Oops
          </p>
          <h1 style={{ fontSize: 22, margin: "12px 0 8px" }}>EzGro BusinessOS hit a problem</h1>
          <p style={{ opacity: 0.7, margin: 0 }}>
            Your data is safe. Please try again.{digest ? ` (Reference: ${digest})` : ""}
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24 }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{
                height: 44,
                padding: "0 20px",
                borderRadius: 12,
                border: 0,
                background: "#ff7a1a",
                color: "#1c0e03",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            {/* A full reload is deliberate: the root layout failed, so client navigation can't be trusted. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                height: 44,
                padding: "0 20px",
                borderRadius: 12,
                border: "1px solid currentColor",
                display: "inline-flex",
                alignItems: "center",
                color: "inherit",
                textDecoration: "none",
                fontWeight: 600,
              }}
            >
              Home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
