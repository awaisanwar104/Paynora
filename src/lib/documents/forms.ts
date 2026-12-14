// Parsing of form submissions for documents. Turns strings into typed service inputs.
import { z } from "zod";
import { parseAmount } from "../money";
import { parseISODate } from "../dates";
import { LedgerError } from "../ledger/validate";
import { parseQuantity } from "./calc";
import type { ContactInput } from "./service";

const opt = (max: number) => z.string().trim().max(max).optional().transform((s) => (s ? s : null));

export const contactSchema = z.object({
  displayName: z.string().trim().min(1, "Enter a display name.").max(100),
  companyName: opt(120),
  email: z.string().trim().max(200).optional().transform((s) => (s ? s : null))
    .refine((s) => !s || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), "Enter a valid email address."),
  phone: opt(40),
  address: opt(500),
  terms: z.string().trim().optional().transform((s, c) => {
    if (!s) return null;
    const n = Number(s);
    if (!Number.isInteger(n) || n < 0 || n > 365) {
      c.addIssue({ code: "custom", message: "Payment terms must be a whole number of days from 0 to 365." });
      return z.NEVER;
    }
    return n;
  }),
  notes: opt(1000),
  currency: z.string().trim().max(3).optional().transform((s) => (s ? s.toUpperCase() : null)),
  isActive: z.string().optional(),
});

export function parseContact(form: FormData): { data: ContactInput } | { error: string } {
  const parsed = contactSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { isActive, ...rest } = parsed.data;
  return { data: { ...rest, ...(form.has("id") ? { isActive: isActive === "1" } : {}) } };
}

export function readPayload<T>(form: FormData, schema: z.ZodType<T>): T {
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("payload")));
  } catch {
    throw new LedgerError("Something went wrong reading the form. Reload and try again.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new LedgerError("Check the form and try again.");
  return parsed.data;
}

export function requireDate(s: string, what = "date"): Date {
  const d = parseISODate(s);
  if (!d) throw new LedgerError(`Enter a valid ${what}.`);
  return d;
}

export function optionalDate(s: string | undefined | null): Date | null {
  return s ? requireDate(s, "due date") : null;
}

export function amountOf(s: string, currency: string, where: string): bigint {
  try {
    return parseAmount(s, currency) ?? 0n;
  } catch (e) {
    throw new LedgerError(`${where}: ${(e as Error).message}.`);
  }
}

export function quantityOf(s: string, where: string): bigint {
  try {
    return parseQuantity(s) ?? 1000n;
  } catch (e) {
    throw new LedgerError(`${where}: ${(e as Error).message}.`);
  }
}

export const spendLineSchema = z.object({ accountId: z.string(), amount: z.string(), description: z.string().max(300).default("") });
export const applicationSchema = z.object({ docId: z.string(), amount: z.string() });
