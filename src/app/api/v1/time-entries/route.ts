import { apiRoute } from "@/lib/integrations/api";
import { createTimeApi, listTime } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listTime(ctx));
export const POST = apiRoute(async (req, ctx) => createTimeApi(req, ctx), { write: true, status: 201 });
