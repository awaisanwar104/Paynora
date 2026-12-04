// Demo data: `npm run db:seed`. Creates demo@paynora.app / PaynoraDemo2026 with a sample company.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createCompany, postJournalEntry, reverseJournalEntry } from "../src/lib/ledger/service";

const db = new PrismaClient();

async function main() {
  const email = "demo@paynora.app";
  if (await db.user.findUnique({ where: { email } })) {
    console.log("Demo user already exists; nothing to do.");
    return;
  }
  const user = await db.user.create({
    data: { email, name: "Demo Owner", passwordHash: await bcrypt.hash("PaynoraDemo2026", 12) },
  });
  const actor = { userId: user.id, userName: user.name };
  const company = await createCompany(actor, {
    name: "Blue Harbor Cafe", industry: "Restaurant", currency: "USD", fiscalYearStartMonth: 1, country: "US",
  });
  const acc = Object.fromEntries((await db.account.findMany({ where: { companyId: company.id } })).map((a) => [a.code, a.id]));
  const today = new Date().toISOString().slice(0, 10);
  const post = async (date: string, memo: string, lines: [string, number, number][]) => {
    if (date > today) return null; // never create future-dated demo entries
    return postJournalEntry(company.id, actor, {
      date: new Date(date),
      memo,
      lines: lines.map(([code, dr, cr]) => ({ accountId: acc[code], debit: BigInt(Math.round(dr * 100)), credit: BigInt(Math.round(cr * 100)) })),
    });
  };

  const year = new Date().getUTCFullYear();
  await post(`${year}-01-02`, "Opening balances", [["1010", 40000, 0], ["1500", 18000, 0], ["3000", 0, 50000], ["2500", 0, 8000]]);
  for (let m = 1; m <= new Date().getUTCMonth() + 1; m++) {
    const mm = String(m).padStart(2, "0");
    const food = 18000 + m * 650, drinks = 5200 + m * 140;
    await post(`${year}-${mm}-05`, `Sales, ${mm}/${year}`, [["1010", food + drinks, 0], ["4020", 0, food], ["4030", 0, drinks]]);
    await post(`${year}-${mm}-06`, "Rent", [["6500", 4200, 0], ["1010", 0, 4200]]);
    await post(`${year}-${mm}-10`, "Produce and supplies", [["5010", food * 0.31, 0], ["2100", 0, food * 0.31]]);
    await post(`${year}-${mm}-15`, "Payroll", [["6900", 9800, 0], ["1010", 0, 9800]]);
    await post(`${year}-${mm}-20`, "Utilities and software", [["6800", 760, 0], ["6600", 129, 0], ["1010", 0, 889]]);
    await post(`${year}-${mm}-25`, "Pay credit card", [["2100", food * 0.31, 0], ["1010", 0, food * 0.31]]);
  }
  const oops = await post(`${year}-02-11`, "Duplicate rent payment (mistake)", [["6500", 4200, 0], ["1010", 0, 4200]]);
  if (oops) await reverseJournalEntry(company.id, actor, oops.id);
  console.log(`Seeded ${company.name}. Log in as ${email} / PaynoraDemo2026`);
}

main().finally(() => db.$disconnect());
