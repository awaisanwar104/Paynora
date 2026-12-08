// Shared plumbing for /api/v1: authentication, scopes, rate limits, JSON errors, money and paging.
import { NextResponse } from "next/server";
import { z } from "zod";
import { LedgerError } from "../ledger/validate";
import { formatAmount, parseAmount } from "../money";
import { db } from "../db";
import { authenticateKey, rateLimited, RATE_LIMIT, type ApiCaller } from "./api-keys";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface ApiContext extends ApiCaller {
  currency: string;
  url: URL;
}

type Handler = (req: Request, ctx: ApiContext, params: Record<string, string>) => Promise<unknown>;

function errorBody(code: string, message: string, status: number, headers?: HeadersInit) {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

/**
 * Wrap an API route. `write` routes need a read-and-write key.
 * Handlers return plain data (sent as JSON) or throw ApiError / LedgerError.
 */
export function apiRoute(handler: Handler, opts: { write?: boolean; status?: number } = {}) {
  return async (req: Request, route: { params: Promise<Record<string, string>> }) => {
    const caller = await authenticateKey(req.headers.get("authorization"));
    if (!caller) return errorBody("unauthorized", "Send a valid API key as: Authorization: Bearer pnk_…", 401, { "www-authenticate": "Bearer" });
    const rl = rateLimited(caller.keyId);
    const headers = { "x-ratelimit-limit": String(RATE_LIMIT), "x-ratelimit-remaining": String(rl.remaining), "x-ratelimit-reset": String(rl.reset) };
    if (rl.limited) return errorBody("rate_limited", `Too many requests. The limit is ${RATE_LIMIT} a minute per key.`, 429, headers);
    if (opts.write && caller.scope !== "WRITE") return errorBody("forbidden", "This key is read only.", 403, headers);
    const company = await db.company.findUnique({ where: { id: caller.companyId }, select: { currency: true } });
    if (!company) return errorBody("unauthorized", "This key's company no longer exists.", 401);
    try {
      const data = await handler(req, { ...caller, currency: company.currency, url: new URL(req.url) }, await route.params);
      return NextResponse.json(data, { status: opts.status ?? 200, headers });
    } catch (e) {
      if (e instanceof ApiError) return errorBody(e.code, e.message, e.status, headers);
      if (e instanceof LedgerError) return errorBody("invalid", e.message, 422, headers);
      if (e instanceof z.ZodError) {
        const i = e.issues[0];
        return errorBody("invalid", `${i.path.join(".") || "body"}: ${i.message}`, 422, headers);
      }
      console.error("API error", e);
      return errorBody("server_error", "Something went wrong on our side.", 500, headers);
    }
  };
}

export async function readJson<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ApiError(400, "bad_json", "The request body must be JSON.");
  }
  return schema.parse(body);
}

/** Money goes out as a decimal string ("1240.50") so no precision is lost. */
export function money(minor: bigint | null | undefined, currency: string): string | null {
  return minor == null ? null : formatAmount(minor, currency).replace(/,/g, "");
}

export function moneyIn(value: string | number, currency: string, field: string): bigint {
  try {
    const v = parseAmount(String(value), currency);
    if (v === null) throw new Error();
    return v;
  } catch {
    throw new ApiError(422, "invalid", `${field}: "${value}" isn't an amount. Send a string like "1240.50".`);
  }
}

export function dateIn(value: string, field: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(422, "invalid", `${field}: use YYYY-MM-DD.`);
  const d = new Date(value + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) throw new ApiError(422, "invalid", `${field}: "${value}" isn't a date.`);
  return d;
}

export const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** `?limit=` (1–100, default 50) and `?cursor=` (the last id of the previous page). */
export function paging(url: URL) {
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
  const cursor = url.searchParams.get("cursor") || undefined;
  return {
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    page<T extends { id: string }>(rows: T[]) {
      const more = rows.length > limit;
      const data = more ? rows.slice(0, limit) : rows;
      return { data, next_cursor: more ? data[data.length - 1].id : null };
    },
  };
}

export function notFound(what: string): never {
  throw new ApiError(404, "not_found", `${what} not found.`);
}
