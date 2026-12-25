"use client";
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main id="main-content" tabIndex={-1} role="alert">
      <h1>Something went wrong</h1>
      <p>Try loading this page again.</p>
      <button type="button" onClick={retry}>
        Try again
      </button>
    </main>
  );
}
