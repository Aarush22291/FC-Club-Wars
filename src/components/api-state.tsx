"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClientApiError, type ApiQuery } from "@/lib/api";

export function useApi<T>(
  query: ApiQuery<T> | null,
  retainOnError?: (error: Error) => boolean,
  initial?: { data: T; etag?: string | null; nextOffset?: number | null },
) {
  const path = query?.key ?? null;
  // Query descriptors are cheap to recreate on each render. Only their stable
  // key changes the resource identity, while the effect uses the current loader.
  const fetchQuery = useEffectEvent((signal: AbortSignal) =>
    query!.fetch({ signal }),
  );
  const initialPath = useRef(path);
  const hasInitial = useRef(initial !== undefined);
  const [result, setResult] = useState<{
    path: string;
    revision: number;
    data: T | null;
    error: Error | null;
    etag: string | null;
    nextOffset: number | null;
  } | null>(() =>
    initial && path
      ? {
          path,
          revision: 0,
          data: initial.data,
          error: null,
          etag: initial.etag ?? null,
          nextOffset: initial.nextOffset ?? null,
        }
      : null,
  );
  const [revision, setRevision] = useState(0);
  const requestedRevision = useRef(0);
  const waiters = useRef<{ revision: number; resolve: () => void }[]>([]);
  useEffect(() => {
    if (result?.path !== path) return;
    const ready = waiters.current.filter(
      (waiter) => waiter.revision <= result.revision,
    );
    waiters.current = waiters.current.filter(
      (waiter) => waiter.revision > result.revision,
    );
    ready.forEach((waiter) => waiter.resolve());
  }, [result, path]);
  const refresh = useCallback((): Promise<void> => {
    if (!path) return Promise.resolve();
    return new Promise((resolve) => {
      const next = ++requestedRevision.current;
      waiters.current.push({ revision: next, resolve });
      setRevision(next);
    });
  }, [path]);

  useEffect(
    () => () => {
      // Resolve pending mutation refreshes when this screen unmounts.
      waiters.current.splice(0).forEach((waiter) => waiter.resolve());
    },
    [],
  );
  useEffect(() => {
    if (initialPath.current !== path) hasInitial.current = false;
    if (!path) {
      waiters.current.splice(0).forEach((waiter) => waiter.resolve());
      return;
    }
    if (revision === 0 && initialPath.current === path && hasInitial.current)
      return;
    const controller = new AbortController();
    fetchQuery(controller.signal)
      .then(({ data, etag, nextOffset }) => {
        if (!controller.signal.aborted)
          setResult({ path, revision, data, etag, nextOffset, error: null });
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
            etag: null,
            nextOffset: null,
          }));
      });
    return () => controller.abort();
  }, [path, revision, retainOnError]);
  const current = result?.path === path ? result : null;
  const loading = Boolean(path && current?.revision !== revision);
  const data = current?.data ?? null;
  const error = loading && !retainOnError ? null : (current?.error ?? null);
  const refreshing = loading && current !== null;
  return {
    data,
    error,
    loading,
    refreshing,
    refresh,
    etag: current?.etag ?? null,
    nextOffset: current?.nextOffset ?? null,
  };
}

export function useMutation(onSuccess?: () => void | Promise<unknown>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);
  const reset = () => {
    if (!busy.current) {
      setError(null);
      setSaved(false);
    }
  };
  async function run(task: () => Promise<unknown>) {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await task();
      setSaved(true);
      await onSuccess?.();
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
  return { pending, error, saved, run, reset };
}

function fieldLabel(field: string) {
  const label = field
    .replace(/\.(\d+)/g, (_, index: string) => ` ${Number(index) + 1}`)
    .replaceAll(".", " · ")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function ErrorNotice({ error }: { error: Error | null }) {
  const pathname = usePathname();
  if (!error) return null;
  return (
    <div role="alert" className="notice error">
      <p>{error.message}</p>
      {error instanceof ClientApiError && error.fieldErrors && (
        <ul>
          {Object.entries(error.fieldErrors).map(([field, message]) => (
            <li key={field}>
              {field === "_request"
                ? message
                : `${fieldLabel(field)}: ${message}`}
            </li>
          ))}
        </ul>
      )}
      {error instanceof ClientApiError && error.status === 401 && (
        <Link href={`/login?returnTo=${encodeURIComponent(pathname)}`}>
          Sign in again
        </Link>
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
        <button type="button" onClick={onRetry}>
          Retry
        </button>
      </>
    );
  return (
    <>
      {loading && <p role="status">Loading…</p>}
      {children}
    </>
  );
}
