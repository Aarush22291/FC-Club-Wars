"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { usePathname } from "next/navigation";

type Confirm = (message: string) => Promise<boolean>;
const ConfirmationContext = createContext<Confirm | null>(null);

export function useConfirmation(): Confirm {
  const confirm = useContext(ConfirmationContext);
  if (!confirm) throw new Error("Confirmation provider is missing.");
  return confirm;
}

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const resolve = useRef<((confirmed: boolean) => void) | null>(null);
  const [message, setMessage] = useState("");
  const pathname = usePathname();

  const confirm: Confirm = useCallback((question) => {
    if (resolve.current || !dialog.current) return Promise.resolve(false);
    return new Promise((complete) => {
      resolve.current = complete;
      // Ensure assistive technology sees the prompt when the native dialog takes focus.
      flushSync(() => setMessage(question));
      dialog.current!.showModal();
    });
  }, []);

  const finish = useCallback((confirmed: boolean) => {
    const complete = resolve.current;
    resolve.current = null;
    if (dialog.current?.open) dialog.current.close();
    complete?.(confirmed);
  }, []);

  // Cancel a confirmation if the active route changes or the provider unmounts.
  useEffect(() => () => finish(false), [pathname, finish]);

  return (
    <ConfirmationContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="confirmation-message"
        onCancel={(event) => {
          event.preventDefault();
          finish(false);
        }}
      >
        <p id="confirmation-message">{message}</p>
        <div className="row">
          <button type="button" autoFocus onClick={() => finish(false)}>
            Cancel
          </button>
          <button type="button" onClick={() => finish(true)}>
            Confirm
          </button>
        </div>
      </dialog>
    </ConfirmationContext.Provider>
  );
}
