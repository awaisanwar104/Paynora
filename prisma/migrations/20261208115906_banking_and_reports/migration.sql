-- CreateEnum
CREATE TYPE "BankTxnStatus" AS ENUM ('FOR_REVIEW', 'ADDED', 'MATCHED', 'EXCLUDED');

-- CreateEnum
CREATE TYPE "RuleDirection" AS ENUM ('ANY', 'IN', 'OUT');

-- CreateTable
CREATE TABLE "BankImport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "added" INTEGER NOT NULL,
    "duplicates" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTransaction" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "importId" TEXT,
    "date" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "fitId" TEXT,
    "fingerprint" TEXT NOT NULL,
    "status" "BankTxnStatus" NOT NULL DEFAULT 'FOR_REVIEW',
    "categoryAccountId" TEXT,
    "payee" TEXT,
    "memo" TEXT,
    "suggestionSource" TEXT,
    "ruleId" TEXT,
    "journalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankRule" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "bankAccountId" TEXT,
    "direction" "RuleDirection" NOT NULL DEFAULT 'ANY',
    "contains" TEXT NOT NULL,
    "amountMin" BIGINT,
    "amountMax" BIGINT,
    "categoryAccountId" TEXT NOT NULL,
    "payee" TEXT,
    "autoAdd" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "vendorName" TEXT,
    "date" DATE,
    "amount" BIGINT,
    "note" TEXT,
    "expenseId" TEXT,
    "bankTransactionId" TEXT,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reconciliation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "statementDate" DATE NOT NULL,
    "statementBalance" BIGINT NOT NULL,
    "beginningBalance" BIGINT NOT NULL,
    "clearedTotal" BIGINT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciledLine" (
    "journalLineId" TEXT NOT NULL,
    "reconciliationId" TEXT NOT NULL,

    CONSTRAINT "ReconciledLine_pkey" PRIMARY KEY ("journalLineId")
);

-- CreateTable
CREATE TABLE "SavedReport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BankImport_companyId_createdAt_idx" ON "BankImport"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "BankTransaction_companyId_status_date_idx" ON "BankTransaction"("companyId", "status", "date");

-- CreateIndex
CREATE INDEX "BankTransaction_journalEntryId_idx" ON "BankTransaction"("journalEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "BankTransaction_accountId_fingerprint_key" ON "BankTransaction"("accountId", "fingerprint");

-- CreateIndex
CREATE INDEX "BankRule_companyId_priority_idx" ON "BankRule"("companyId", "priority");

-- CreateIndex
CREATE INDEX "Receipt_companyId_createdAt_idx" ON "Receipt"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "Reconciliation_accountId_statementDate_idx" ON "Reconciliation"("accountId", "statementDate");

-- CreateIndex
CREATE INDEX "ReconciledLine_reconciliationId_idx" ON "ReconciledLine"("reconciliationId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedReport_companyId_name_key" ON "SavedReport"("companyId", "name");

-- AddForeignKey
ALTER TABLE "BankImport" ADD CONSTRAINT "BankImport_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankImport" ADD CONSTRAINT "BankImport_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_categoryAccountId_fkey" FOREIGN KEY ("categoryAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_importId_fkey" FOREIGN KEY ("importId") REFERENCES "BankImport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "BankRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankRule" ADD CONSTRAINT "BankRule_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankRule" ADD CONSTRAINT "BankRule_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankRule" ADD CONSTRAINT "BankRule_categoryAccountId_fkey" FOREIGN KEY ("categoryAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_bankTransactionId_fkey" FOREIGN KEY ("bankTransactionId") REFERENCES "BankTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciledLine" ADD CONSTRAINT "ReconciledLine_journalLineId_fkey" FOREIGN KEY ("journalLineId") REFERENCES "JournalLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciledLine" ADD CONSTRAINT "ReconciledLine_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "Reconciliation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Integrity rules the database enforces itself.
ALTER TABLE "BankTransaction" ADD CONSTRAINT bank_txn_nonzero CHECK ("amount" <> 0);
ALTER TABLE "BankTransaction" ADD CONSTRAINT bank_txn_posted_has_entry CHECK (("status" IN ('ADDED', 'MATCHED')) = ("journalEntryId" IS NOT NULL));
ALTER TABLE "Receipt" ADD CONSTRAINT receipt_size CHECK ("size" > 0 AND "size" <= 5242880);
ALTER TABLE "BankRule" ADD CONSTRAINT bank_rule_amounts CHECK ("amountMin" IS NULL OR "amountMax" IS NULL OR "amountMin" <= "amountMax");
ALTER TABLE "BankRule" ADD CONSTRAINT bank_rule_contains CHECK (length(trim("contains")) > 0);
-- A journal entry backs at most one bank line per account (a transfer backs one line in each).
CREATE UNIQUE INDEX "BankTransaction_account_entry_key" ON "BankTransaction"("accountId", "journalEntryId") WHERE "journalEntryId" IS NOT NULL;
