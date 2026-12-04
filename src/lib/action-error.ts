import { LedgerError } from "./ledger/validate";

/** Turn expected errors into a message for the form; rethrow anything unexpected (incl. redirects). */
export function toFormError(e: unknown): { error: string } {
  if (e instanceof LedgerError) return { error: e.message };
  throw e;
}
