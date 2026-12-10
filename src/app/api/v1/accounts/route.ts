import { apiRoute } from "@/lib/integrations/api";
import { listAccounts } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listAccounts(ctx));
