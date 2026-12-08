import { apiRoute } from "@/lib/integrations/api";
import { createVendorApi, listVendors } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listVendors(ctx));
export const POST = apiRoute(async (req, ctx) => createVendorApi(req, ctx), { write: true, status: 201 });
