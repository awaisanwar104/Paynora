import type { FormState } from "@/components/form";

const SECRET = /password|token|payload/i;

/**
 * React 19 resets a form after its action runs. When an action fails, send back what the
 * person typed (never passwords) so the form can show it again via defaultValue.
 */
export function keepValues(fn: (s: FormState, f: FormData) => Promise<FormState>) {
  return async (s: FormState, f: FormData): Promise<FormState> => {
    const r = await fn(s, f);
    if (r?.error) {
      const values: Record<string, string> = {};
      for (const [k, v] of f.entries()) if (typeof v === "string" && !SECRET.test(k) && !k.startsWith("$")) values[k] = v;
      return { ...r, values };
    }
    return r;
  };
}
