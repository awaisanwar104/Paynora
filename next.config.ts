import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Receipts and attachments are uploaded through server actions; allow up to 5 MB plus form overhead.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
