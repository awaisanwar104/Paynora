import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Prisma owns migrations locally; Netlify Database applies its own copy on deploy.
// The two folders must stay identical, or production drifts from development.
describe("migrations", () => {
  it("netlify/database/migrations mirrors prisma/migrations", () => {
    const prisma = readdirSync("prisma/migrations").filter((n) => /^\d+_/.test(n));
    const netlify = readdirSync("netlify/database/migrations");
    expect(netlify.sort()).toEqual(prisma.sort());
    for (const name of prisma) {
      expect(readFileSync(`netlify/database/migrations/${name}/migration.sql`, "utf8")).toBe(
        readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8"),
      );
    }
  });
});
