// The site's own address, for links in emails. APP_URL wins; on Netlify, URL is the site's main
// address; otherwise the address of the current request.
import { headers } from "next/headers";

export async function appUrl(): Promise<string> {
  const fixed = process.env.APP_URL || process.env.URL;
  if (fixed) return fixed.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
