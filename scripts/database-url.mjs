// Builds DATABASE_URL from the standard Postgres variables (PGHOST, PGUSER,
// PGPASSWORD, PGDATABASE) when DATABASE_URL itself is not set. Netlify stores
// the Neon credentials that way. Used by the build (below) and by src/lib/db.ts.
export function databaseUrl(env = process.env) {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  const { PGHOST, PGUSER, PGPASSWORD, PGDATABASE } = env;
  if (!PGHOST || !PGUSER || !PGPASSWORD) return undefined;
  const user = encodeURIComponent(PGUSER);
  const pass = encodeURIComponent(PGPASSWORD);
  const db = encodeURIComponent(PGDATABASE || "neondb");
  return `postgresql://${user}:${pass}@${PGHOST}/${db}?sslmode=require`;
}

// `node scripts/database-url.mjs <command...>` runs the command with DATABASE_URL set.
if (import.meta.url === `file://${process.argv[1]}`) {
  const { spawnSync } = await import("node:child_process");
  const url = databaseUrl();
  if (!url) {
    console.error("No database configured: set DATABASE_URL, or PGHOST, PGUSER and PGPASSWORD.");
    process.exit(1);
  }
  const [cmd, ...args] = process.argv.slice(2);
  const r = spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, DATABASE_URL: url }, shell: true });
  process.exit(r.status ?? 1);
}
