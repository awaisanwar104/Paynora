"use client";
import { useFormStatus } from "react-dom";

export type FormState = { error?: string; ok?: string; values?: Record<string, string> } | undefined;

export function SubmitButton({
  children,
  pendingText,
  className = "pn-btn pn-btn-primary",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || rest.disabled} {...rest}>
      {pending ? pendingText ?? "Saving…" : children}
    </button>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <div role="alert" className="pn-alert pn-alert-error">{state.error}</div>;
  if (state.ok) return <div role="status" className="pn-alert pn-alert-success">{state.ok}</div>;
  return null;
}
