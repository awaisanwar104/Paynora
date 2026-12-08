import { apiRoute } from "@/lib/integrations/api";
import { createExpenseApi, listExpenses } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listExpenses(ctx));
export const POST = apiRoute(async (req, ctx) => createExpenseApi(req, ctx), { write: true, status: 201 });
