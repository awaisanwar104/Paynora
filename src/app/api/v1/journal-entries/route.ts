import { apiRoute } from "@/lib/integrations/api";
import { createJournalEntryApi, listJournalEntries } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listJournalEntries(ctx));
export const POST = apiRoute(async (req, ctx) => createJournalEntryApi(req, ctx), { write: true, status: 201 });
