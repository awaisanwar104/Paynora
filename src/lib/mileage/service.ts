// Mileage log: business trips at a per-mile (or per-km) rate. A log for tax and reimbursement;
// it posts nothing to the books.
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { lineAmount } from "../documents/calc";

export interface TripInput {
  date: Date;
  driver: string;
  vehicle?: string | null;
  origin?: string | null;
  destination?: string | null;
  purpose: string;
  distance: bigint; // thousandths
  business: boolean;
  rate?: bigint | null; // per unit; defaults to the company's rate
  customerId?: string | null;
}

export async function saveMileageSettings(companyId: string, actor: Actor, input: { rate: bigint | null; unit: "mi" | "km" }) {
  if (input.rate != null && input.rate < 0n) throw new LedgerError("The rate can't be negative.");
  return db.$transaction(async (tx) => {
    await tx.company.update({ where: { id: companyId }, data: { mileageRate: input.rate, mileageUnit: input.unit } });
    await audit(tx, companyId, actor, { action: "company.mileage", entityType: "Company", entityId: companyId, summary: "Updated the mileage rate", after: input });
  });
}

export async function logTrip(companyId: string, actor: Actor, input: TripInput) {
  if (!input.purpose.trim()) throw new LedgerError("Say what the trip was for.");
  if (!input.driver.trim()) throw new LedgerError("Enter who drove.");
  if (input.distance <= 0n) throw new LedgerError("Enter the distance.");
  if (input.distance > 10_000_000n) throw new LedgerError("That's a very long trip. Check the distance.");
  return db.$transaction(async (tx) => {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const rate = input.rate ?? company.mileageRate ?? 0n;
    if (rate < 0n) throw new LedgerError("The rate can't be negative.");
    if (input.customerId && !(await tx.customer.findFirst({ where: { id: input.customerId, companyId } }))) throw new LedgerError("That customer doesn't exist.");
    const t = await tx.mileageTrip.create({
      data: {
        companyId, date: toLedgerDate(input.date), driver: input.driver.trim(), vehicle: input.vehicle || null, origin: input.origin || null,
        destination: input.destination || null, purpose: input.purpose.trim(), distance: input.distance, unit: company.mileageUnit,
        business: input.business, rate, amount: input.business ? lineAmount(input.distance, rate) : 0n, customerId: input.customerId || null, userId: actor.userId,
      },
    });
    await audit(tx, companyId, actor, { action: "mileage.create", entityType: "MileageTrip", entityId: t.id, summary: `Logged a ${input.business ? "business" : "personal"} trip: ${t.purpose}`, after: t });
    return t;
  });
}

export async function deleteTrip(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const t = await tx.mileageTrip.findFirst({ where: { id, companyId } });
    if (!t) throw new LedgerError("Trip not found.");
    await tx.mileageTrip.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "mileage.delete", entityType: "MileageTrip", entityId: id, summary: `Deleted a trip: ${t.purpose}`, before: t });
  });
}
