"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/server/action";

type Action = (state: ActionState, fd: FormData) => Promise<ActionState>;

export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  hidden,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  hidden?: Record<string, string>;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state && !state.error) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      {state?.error && <p className="msg-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="msg-ok" role="status">{state.ok}</p>}
    </form>
  );
}

export function Submit({ children, className = "btn", pendingText }: { children: ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? pendingText ?? "Chwileczkę…" : children}
    </button>
  );
}

/** Mały formularz z jednym przyciskiem. */
export function ActionButton({
  action,
  hidden,
  children,
  className = "btn-secondary",
}: {
  action: Action;
  hidden: Record<string, string>;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ActionForm action={action} hidden={hidden} className="inline-block">
      <Submit className={className}>{children}</Submit>
    </ActionForm>
  );
}

/** Przycisk wymagający potwierdzenia (bez okienek przeglądarki). */
export function ConfirmButton({
  action,
  hidden,
  label,
  question,
  confirmLabel = "Tak",
  className = "btn-secondary",
}: {
  action: Action;
  hidden: Record<string, string>;
  label: string;
  question: string;
  confirmLabel?: string;
  className?: string;
}) {
  return (
    <details className="inline-block align-top">
      <summary className={`${className} list-none cursor-pointer`}>{label}</summary>
      <div className="mt-2 rounded-lg border border-stone-200 bg-white p-3 text-sm shadow-sm">
        <p className="mb-2">{question}</p>
        <ActionForm action={action} hidden={hidden}>
          <Submit className="btn-danger">{confirmLabel}</Submit>
        </ActionForm>
      </div>
    </details>
  );
}
