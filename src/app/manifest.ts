import type { MetadataRoute } from "next";

/** Lets people add Paynora to their phone's home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Paynora",
    short_name: "Paynora",
    description: "Calm, precise accounting for growing businesses.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0E1330",
    theme_color: "#0E1330",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Log time", url: "/time" },
      { name: "Upload a receipt", url: "/banking/receipts" },
      { name: "New invoice", url: "/sales/invoices/new" },
    ],
  };
}
