"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { api, ClientApiError } from "@/lib/api-client";

export function useApi<T>(
  path: string | null,
  retainOnError?: (error: Error) => boolean,
) {
  const [result, setResult] = useState<{
    path: string;
    revision: number;
    data: T | null;
    error: Error | null;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((current) => current + 1), []);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted)
          setResult({ path, revision, data, error: null });
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            path,
            revision,
            data:
              previous?.path === path && retainOnError?.(failure)
                ? previous.data
                : null,
            error: failure,
          }));
      });
    return () => controller.abort();
  }, [path, revision, retainOnError]);
  const current = result?.path === path ? result : null;
  const loading = Boolean(path && current?.revision !== revision);
  const data = current?.data ?? null;
  const error = loading && !retainOnError ? null : (current?.error ?? null);
  const refreshing = loading && current !== null;
  return { data, error, loading, refreshing, refresh };
}

export function useMutation(onSuccess?: () => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);
  async function run(task: () => Promise<unknown>) {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await task();
      setSaved(true);
      onSuccess?.();
      return true;
    } catch (failure) {
      setError(
        failure instanceof Error ? failure : new Error("The request failed."),
      );
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { pending, error, saved, run };
}

export function ErrorNotice({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="notice error">
      <p>{error.message}</p>
      {error instanceof ClientApiError && error.fieldErrors && (
        <ul>
          {Object.entries(error.fieldErrors).map(([field, message]) => (
            <li key={field}>
              {field}: {message}
            </li>
          ))}
        </ul>
      )}
      {error instanceof ClientApiError && error.status === 401 && (
        <Link href="/login">Sign in again</Link>
      )}
    </div>
  );
}

export function Feedback({
  error,
  saved,
}: {
  error: Error | null;
  saved: boolean;
}) {
  return (
    <>
      <ErrorNotice error={error} />
      {saved && (
        <p role="status" className="notice">
          Saved.
        </p>
      )}
    </>
  );
}

export function FetchState({
  loading,
  error,
  onRetry,
  children,
}: {
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (error)
    return (
      <>
        <ErrorNotice error={error} />
        <button onClick={onRetry}>Retry</button>
      </>
    );
  return (
    <>
      {loading && <p role="status">Loading…</p>}
      {children}
    </>
  );
}
