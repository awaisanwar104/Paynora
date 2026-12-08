import { apiRoute } from "@/lib/integrations/api";
import { createInvoiceApi, listInvoices } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listInvoices(ctx));
export const POST = apiRoute(async (req, ctx) => createInvoiceApi(req, ctx), { write: true, status: 201 });
