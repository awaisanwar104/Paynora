import { apiRoute } from "@/lib/integrations/api";
import { createProjectApi, listProjects } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listProjects(ctx));
export const POST = apiRoute(async (req, ctx) => createProjectApi(req, ctx), { write: true, status: 201 });
