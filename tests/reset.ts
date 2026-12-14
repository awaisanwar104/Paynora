import { db } from "@/lib/db";

/** Empty the test database. Documents and journal lines first: they point at accounts. */
export async function resetDb() {
  await db.$executeRawUnsafe(`TRUNCATE "MileageTrip","AssetDepreciation","DepreciationRun","FixedAsset","InventoryAdjustment","RecurringTemplate","VendorRefund","VendorCreditApplication","VendorCreditLine","VendorCredit","PurchaseOrderLine","PurchaseOrder","CustomerRefund","CreditApplication","CreditNoteLine","CreditNote","SalesReceiptLine","SalesReceipt","EstimateLine","Estimate","ExchangeRate","BudgetLine","Budget","TrackingClass","Location","RecoveryCode","LoginChallenge","WebhookDelivery","WebhookEndpoint","ApiKey","TimeEntry","PayStub","PayRun","PayrollLiabilityPayment","PayrollItem","PayrollSettings","Employee","Project","SavedReport","ReconciledLine","Reconciliation","Receipt","BankTransaction","BankImport","BankRule","PaymentApplication","Payment","InvoiceLine","Invoice","BillPaymentApplication","BillPayment","BillLine","Bill","ExpenseLine","Expense","Item","TaxRate","Customer","Vendor","AuditLog","JournalLine","JournalEntry","Account","Invite","Membership","Session","Company","User" CASCADE`);
}
