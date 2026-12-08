import { apiRoute } from "@/lib/integrations/api";
import { createCustomerApi, listCustomers } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listCustomers(ctx));
export const POST = apiRoute(async (req, ctx) => createCustomerApi(req, ctx), { write: true, status: 201 });
