"use client";
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <section role="alert">
      <h1>Something went wrong</h1>
      <p>Try loading this page again.</p>
      <button onClick={retry}>Try again</button>
    </section>
  );
}
