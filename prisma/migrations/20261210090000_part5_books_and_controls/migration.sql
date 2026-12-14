-- CreateEnum
CREATE TYPE "EstimateStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'INVOICED');

-- CreateEnum
CREATE TYPE "PoStatus" AS ENUM ('OPEN', 'BILLED', 'CLOSED');

-- CreateEnum
CREATE TYPE "RecurringKind" AS ENUM ('INVOICE', 'BILL', 'JOURNAL');

-- CreateEnum
CREATE TYPE "RecurringUnit" AS ENUM ('WEEK', 'MONTH', 'YEAR');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('ACTIVE', 'DISPOSED');

-- AlterEnum
ALTER TYPE "ItemType" ADD VALUE 'INVENTORY';

-- AlterTable
ALTER TABLE "Bill" ADD COLUMN     "classId" TEXT,
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "fxRate" BIGINT NOT NULL DEFAULT 100000000,
ADD COLUMN     "homePaid" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "homeTotal" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "locationId" TEXT,
ADD COLUMN     "recurringId" TEXT;

-- AlterTable
ALTER TABLE "BillLine" ADD COLUMN     "itemId" TEXT,
ADD COLUMN     "quantity" BIGINT;

-- AlterTable
ALTER TABLE "BillPayment" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "fxRate" BIGINT NOT NULL DEFAULT 100000000,
ADD COLUMN     "homeAmount" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "BillPaymentApplication" ADD COLUMN     "homeAmount" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "lateFeeAccountId" TEXT,
ADD COLUMN     "lateFeeAmount" BIGINT,
ADD COLUMN     "lateFeeAuto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lateFeeBps" INTEGER,
ADD COLUMN     "lateFeeGraceDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lateFeeType" TEXT,
ADD COLUMN     "mileageRate" BIGINT,
ADD COLUMN     "mileageUnit" TEXT NOT NULL DEFAULT 'mi',
ADD COLUMN     "nextCreditNoteNumber" INTEGER NOT NULL DEFAULT 1001,
ADD COLUMN     "nextEstimateNumber" INTEGER NOT NULL DEFAULT 1001,
ADD COLUMN     "nextPoNumber" INTEGER NOT NULL DEFAULT 1001,
ADD COLUMN     "nextReceiptNumber" INTEGER NOT NULL DEFAULT 1001;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "currency" TEXT;

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "classId" TEXT,
ADD COLUMN     "locationId" TEXT;

-- AlterTable
ALTER TABLE "ExpenseLine" ADD COLUMN     "itemId" TEXT,
ADD COLUMN     "quantity" BIGINT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "classId" TEXT,
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "fxRate" BIGINT NOT NULL DEFAULT 100000000,
ADD COLUMN     "homePaid" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "homeTotal" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "lateFeeForId" TEXT,
ADD COLUMN     "locationId" TEXT,
ADD COLUMN     "recurringId" TEXT;

-- AlterTable
ALTER TABLE "InvoiceLine" ADD COLUMN     "costAmount" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "assetAccountId" TEXT,
ADD COLUMN     "qtyOnHand" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "reorderPoint" BIGINT,
ADD COLUMN     "stockValue" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "JournalLine" ADD COLUMN     "classId" TEXT,
ADD COLUMN     "locationId" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "fxRate" BIGINT NOT NULL DEFAULT 100000000,
ADD COLUMN     "homeAmount" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PaymentApplication" ADD COLUMN     "homeAmount" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN     "totpSecret" TEXT;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "currency" TEXT;

-- CreateTable
CREATE TABLE "RecoveryCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingClass" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackingClass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "classId" TEXT,
    "locationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetLine" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "BudgetLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT '',
    "date" DATE NOT NULL,
    "rate" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Estimate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "expiryDate" DATE,
    "memo" TEXT,
    "currency" TEXT NOT NULL DEFAULT '',
    "subtotal" BIGINT NOT NULL,
    "taxTotal" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "status" "EstimateStatus" NOT NULL DEFAULT 'PENDING',
    "invoiceId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Estimate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EstimateLine" (
    "id" TEXT NOT NULL,
    "estimateId" TEXT NOT NULL,
    "itemId" TEXT,
    "description" TEXT NOT NULL,
    "quantity" BIGINT NOT NULL,
    "unitPrice" BIGINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "accountId" TEXT NOT NULL,
    "taxRateId" TEXT,
    "taxAmount" BIGINT NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL,

    CONSTRAINT "EstimateLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesReceipt" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "customerId" TEXT,
    "date" DATE NOT NULL,
    "depositAccountId" TEXT NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "memo" TEXT,
    "subtotal" BIGINT NOT NULL,
    "taxTotal" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'POSTED',
    "journalEntryId" TEXT NOT NULL,
    "classId" TEXT,
    "locationId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "itemId" TEXT,
    "description" TEXT NOT NULL,
    "quantity" BIGINT NOT NULL,
    "unitPrice" BIGINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "accountId" TEXT NOT NULL,
    "taxRateId" TEXT,
    "taxAmount" BIGINT NOT NULL DEFAULT 0,
    "costAmount" BIGINT NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL,

    CONSTRAINT "SalesReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditNote" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "memo" TEXT,
    "currency" TEXT NOT NULL DEFAULT '',
    "fxRate" BIGINT NOT NULL DEFAULT 100000000,
    "subtotal" BIGINT NOT NULL,
    "taxTotal" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "homeTotal" BIGINT NOT NULL DEFAULT 0,
    "amountUsed" BIGINT NOT NULL DEFAULT 0,
    "homeUsed" BIGINT NOT NULL DEFAULT 0,
    "status" "DocStatus" NOT NULL DEFAULT 'POSTED',
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditNoteLine" (
    "id" TEXT NOT NULL,
    "creditNoteId" TEXT NOT NULL,
    "itemId" TEXT,
    "description" TEXT NOT NULL,
    "quantity" BIGINT NOT NULL,
    "unitPrice" BIGINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "accountId" TEXT NOT NULL,
    "taxRateId" TEXT,
    "taxAmount" BIGINT NOT NULL DEFAULT 0,
    "costAmount" BIGINT NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL,

    CONSTRAINT "CreditNoteLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditApplication" (
    "id" TEXT NOT NULL,
    "creditNoteId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "homeAmount" BIGINT NOT NULL DEFAULT 0,
    "creditHome" BIGINT NOT NULL,
    "journalEntryId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerRefund" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "creditNoteId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "homeAmount" BIGINT NOT NULL DEFAULT 0,
    "fxRate" BIGINT NOT NULL DEFAULT 100000000,
    "accountId" TEXT NOT NULL,
    "reference" TEXT,
    "status" "DocStatus" NOT NULL DEFAULT 'POSTED',
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "expectedDate" DATE,
    "memo" TEXT,
    "shipTo" TEXT,
    "currency" TEXT NOT NULL DEFAULT '',
    "total" BIGINT NOT NULL,
    "status" "PoStatus" NOT NULL DEFAULT 'OPEN',
    "billId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "itemId" TEXT,
    "accountId" TEXT NOT NULL,
    "description" TEXT,
    "quantity" BIGINT NOT NULL,
    "unitCost" BIGINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorCredit" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "reference" TEXT,
    "date" DATE NOT NULL,
    "memo" TEXT,
    "currency" TEXT NOT NULL DEFAULT '',
    "fxRate" BIGINT NOT NULL DEFAULT 100000000,
    "total" BIGINT NOT NULL,
    "homeTotal" BIGINT NOT NULL DEFAULT 0,
    "amountUsed" BIGINT NOT NULL DEFAULT 0,
    "homeUsed" BIGINT NOT NULL DEFAULT 0,
    "status" "DocStatus" NOT NULL DEFAULT 'POSTED',
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorCreditLine" (
    "id" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "itemId" TEXT,
    "quantity" BIGINT,
    "description" TEXT,
    "amount" BIGINT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "VendorCreditLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorCreditApplication" (
    "id" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "homeAmount" BIGINT NOT NULL DEFAULT 0,
    "creditHome" BIGINT NOT NULL,
    "journalEntryId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorCreditApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorRefund" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "homeAmount" BIGINT NOT NULL DEFAULT 0,
    "fxRate" BIGINT NOT NULL DEFAULT 100000000,
    "accountId" TEXT NOT NULL,
    "reference" TEXT,
    "status" "DocStatus" NOT NULL DEFAULT 'POSTED',
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "RecurringKind" NOT NULL,
    "every" INTEGER NOT NULL DEFAULT 1,
    "unit" "RecurringUnit" NOT NULL DEFAULT 'MONTH',
    "nextDate" DATE NOT NULL,
    "endDate" DATE,
    "remaining" INTEGER,
    "payload" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lastError" TEXT,
    "runCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecurringTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryAdjustment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "quantityDelta" BIGINT NOT NULL,
    "valueDelta" BIGINT NOT NULL,
    "offsetAccountId" TEXT NOT NULL,
    "memo" TEXT,
    "status" "DocStatus" NOT NULL DEFAULT 'POSTED',
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FixedAsset" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "assetAccountId" TEXT NOT NULL,
    "accumAccountId" TEXT NOT NULL,
    "expenseAccountId" TEXT NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "cost" BIGINT NOT NULL,
    "salvage" BIGINT NOT NULL DEFAULT 0,
    "lifeMonths" INTEGER NOT NULL,
    "depreciated" BIGINT NOT NULL DEFAULT 0,
    "status" "AssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "disposedAt" DATE,
    "disposalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FixedAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DepreciationRun" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "throughDate" DATE NOT NULL,
    "total" BIGINT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DepreciationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetDepreciation" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "AssetDepreciation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MileageTrip" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "driver" TEXT NOT NULL,
    "vehicle" TEXT,
    "origin" TEXT,
    "destination" TEXT,
    "purpose" TEXT NOT NULL,
    "distance" BIGINT NOT NULL,
    "unit" TEXT NOT NULL,
    "business" BOOLEAN NOT NULL DEFAULT true,
    "rate" BIGINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "customerId" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MileageTrip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecoveryCode_userId_idx" ON "RecoveryCode"("userId");

-- CreateIndex
CREATE INDEX "LoginChallenge_userId_idx" ON "LoginChallenge"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TrackingClass_companyId_name_key" ON "TrackingClass"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Location_companyId_name_key" ON "Location"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Budget_companyId_name_key" ON "Budget"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetLine_budgetId_accountId_month_key" ON "BudgetLine"("budgetId", "accountId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeRate_companyId_currency_date_key" ON "ExchangeRate"("companyId", "currency", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Estimate_invoiceId_key" ON "Estimate"("invoiceId");

-- CreateIndex
CREATE INDEX "Estimate_companyId_date_idx" ON "Estimate"("companyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Estimate_companyId_number_key" ON "Estimate"("companyId", "number");

-- CreateIndex
CREATE INDEX "EstimateLine_estimateId_idx" ON "EstimateLine"("estimateId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReceipt_journalEntryId_key" ON "SalesReceipt"("journalEntryId");

-- CreateIndex
CREATE INDEX "SalesReceipt_companyId_date_idx" ON "SalesReceipt"("companyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReceipt_companyId_number_key" ON "SalesReceipt"("companyId", "number");

-- CreateIndex
CREATE INDEX "SalesReceiptLine_receiptId_idx" ON "SalesReceiptLine"("receiptId");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_journalEntryId_key" ON "CreditNote"("journalEntryId");

-- CreateIndex
CREATE INDEX "CreditNote_companyId_date_idx" ON "CreditNote"("companyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_companyId_number_key" ON "CreditNote"("companyId", "number");

-- CreateIndex
CREATE INDEX "CreditNoteLine_creditNoteId_idx" ON "CreditNoteLine"("creditNoteId");

-- CreateIndex
CREATE UNIQUE INDEX "CreditApplication_journalEntryId_key" ON "CreditApplication"("journalEntryId");

-- CreateIndex
CREATE INDEX "CreditApplication_invoiceId_idx" ON "CreditApplication"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerRefund_journalEntryId_key" ON "CustomerRefund"("journalEntryId");

-- CreateIndex
CREATE INDEX "CustomerRefund_creditNoteId_idx" ON "CustomerRefund"("creditNoteId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_billId_key" ON "PurchaseOrder"("billId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_companyId_date_idx" ON "PurchaseOrder"("companyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_companyId_number_key" ON "PurchaseOrder"("companyId", "number");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_orderId_idx" ON "PurchaseOrderLine"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorCredit_journalEntryId_key" ON "VendorCredit"("journalEntryId");

-- CreateIndex
CREATE INDEX "VendorCredit_companyId_date_idx" ON "VendorCredit"("companyId", "date");

-- CreateIndex
CREATE INDEX "VendorCreditLine_creditId_idx" ON "VendorCreditLine"("creditId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorCreditApplication_journalEntryId_key" ON "VendorCreditApplication"("journalEntryId");

-- CreateIndex
CREATE INDEX "VendorCreditApplication_billId_idx" ON "VendorCreditApplication"("billId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorRefund_journalEntryId_key" ON "VendorRefund"("journalEntryId");

-- CreateIndex
CREATE INDEX "VendorRefund_creditId_idx" ON "VendorRefund"("creditId");

-- CreateIndex
CREATE INDEX "RecurringTemplate_isActive_nextDate_idx" ON "RecurringTemplate"("isActive", "nextDate");

-- CreateIndex
CREATE UNIQUE INDEX "RecurringTemplate_companyId_name_key" ON "RecurringTemplate"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryAdjustment_journalEntryId_key" ON "InventoryAdjustment"("journalEntryId");

-- CreateIndex
CREATE INDEX "InventoryAdjustment_itemId_date_idx" ON "InventoryAdjustment"("itemId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "FixedAsset_disposalEntryId_key" ON "FixedAsset"("disposalEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "FixedAsset_companyId_name_key" ON "FixedAsset"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "DepreciationRun_journalEntryId_key" ON "DepreciationRun"("journalEntryId");

-- CreateIndex
CREATE INDEX "DepreciationRun_companyId_throughDate_idx" ON "DepreciationRun"("companyId", "throughDate");

-- CreateIndex
CREATE UNIQUE INDEX "AssetDepreciation_runId_assetId_key" ON "AssetDepreciation"("runId", "assetId");

-- CreateIndex
CREATE INDEX "MileageTrip_companyId_date_idx" ON "MileageTrip"("companyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_lateFeeForId_key" ON "Invoice"("lateFeeForId");

-- CreateIndex
CREATE INDEX "JournalLine_classId_idx" ON "JournalLine"("classId");

-- CreateIndex
CREATE INDEX "JournalLine_locationId_idx" ON "JournalLine"("locationId");

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TrackingClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Item" ADD CONSTRAINT "Item_assetAccountId_fkey" FOREIGN KEY ("assetAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TrackingClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_lateFeeForId_fkey" FOREIGN KEY ("lateFeeForId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "RecurringTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TrackingClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "RecurringTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillLine" ADD CONSTRAINT "BillLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TrackingClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseLine" ADD CONSTRAINT "ExpenseLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoginChallenge" ADD CONSTRAINT "LoginChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingClass" ADD CONSTRAINT "TrackingClass_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TrackingClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "Budget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeRate" ADD CONSTRAINT "ExchangeRate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "Estimate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_taxRateId_fkey" FOREIGN KEY ("taxRateId") REFERENCES "TaxRate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceipt" ADD CONSTRAINT "SalesReceipt_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceipt" ADD CONSTRAINT "SalesReceipt_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceipt" ADD CONSTRAINT "SalesReceipt_depositAccountId_fkey" FOREIGN KEY ("depositAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceipt" ADD CONSTRAINT "SalesReceipt_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TrackingClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceipt" ADD CONSTRAINT "SalesReceipt_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceiptLine" ADD CONSTRAINT "SalesReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "SalesReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceiptLine" ADD CONSTRAINT "SalesReceiptLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceiptLine" ADD CONSTRAINT "SalesReceiptLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceiptLine" ADD CONSTRAINT "SalesReceiptLine_taxRateId_fkey" FOREIGN KEY ("taxRateId") REFERENCES "TaxRate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNoteLine" ADD CONSTRAINT "CreditNoteLine_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNoteLine" ADD CONSTRAINT "CreditNoteLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNoteLine" ADD CONSTRAINT "CreditNoteLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNoteLine" ADD CONSTRAINT "CreditNoteLine_taxRateId_fkey" FOREIGN KEY ("taxRateId") REFERENCES "TaxRate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditApplication" ADD CONSTRAINT "CreditApplication_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditApplication" ADD CONSTRAINT "CreditApplication_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerRefund" ADD CONSTRAINT "CustomerRefund_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerRefund" ADD CONSTRAINT "CustomerRefund_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCredit" ADD CONSTRAINT "VendorCredit_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCredit" ADD CONSTRAINT "VendorCredit_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCreditLine" ADD CONSTRAINT "VendorCreditLine_creditId_fkey" FOREIGN KEY ("creditId") REFERENCES "VendorCredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCreditLine" ADD CONSTRAINT "VendorCreditLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCreditLine" ADD CONSTRAINT "VendorCreditLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCreditApplication" ADD CONSTRAINT "VendorCreditApplication_creditId_fkey" FOREIGN KEY ("creditId") REFERENCES "VendorCredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCreditApplication" ADD CONSTRAINT "VendorCreditApplication_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorRefund" ADD CONSTRAINT "VendorRefund_creditId_fkey" FOREIGN KEY ("creditId") REFERENCES "VendorCredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorRefund" ADD CONSTRAINT "VendorRefund_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringTemplate" ADD CONSTRAINT "RecurringTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryAdjustment" ADD CONSTRAINT "InventoryAdjustment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryAdjustment" ADD CONSTRAINT "InventoryAdjustment_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryAdjustment" ADD CONSTRAINT "InventoryAdjustment_offsetAccountId_fkey" FOREIGN KEY ("offsetAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_assetAccountId_fkey" FOREIGN KEY ("assetAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_accumAccountId_fkey" FOREIGN KEY ("accumAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_expenseAccountId_fkey" FOREIGN KEY ("expenseAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepreciationRun" ADD CONSTRAINT "DepreciationRun_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetDepreciation" ADD CONSTRAINT "AssetDepreciation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "DepreciationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetDepreciation" ADD CONSTRAINT "AssetDepreciation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "FixedAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MileageTrip" ADD CONSTRAINT "MileageTrip_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MileageTrip" ADD CONSTRAINT "MileageTrip_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------- backfill: everything so far was in the company's currency
UPDATE "Invoice" i SET "currency" = c."currency", "homeTotal" = i."total", "homePaid" = i."amountPaid" FROM "Company" c WHERE c.id = i."companyId";
UPDATE "Bill" b SET "currency" = c."currency", "homeTotal" = b."total", "homePaid" = b."amountPaid" FROM "Company" c WHERE c.id = b."companyId";
UPDATE "Payment" p SET "currency" = c."currency", "homeAmount" = p."amount" FROM "Company" c WHERE c.id = p."companyId";
UPDATE "BillPayment" p SET "currency" = c."currency", "homeAmount" = p."amount" FROM "Company" c WHERE c.id = p."companyId";
UPDATE "PaymentApplication" SET "homeAmount" = "amount";
UPDATE "BillPaymentApplication" SET "homeAmount" = "amount";
ALTER TABLE "Invoice" ALTER COLUMN "currency" DROP DEFAULT, ALTER COLUMN "homeTotal" DROP DEFAULT;
ALTER TABLE "Bill" ALTER COLUMN "currency" DROP DEFAULT, ALTER COLUMN "homeTotal" DROP DEFAULT;
ALTER TABLE "Payment" ALTER COLUMN "currency" DROP DEFAULT, ALTER COLUMN "homeAmount" DROP DEFAULT;
ALTER TABLE "BillPayment" ALTER COLUMN "currency" DROP DEFAULT, ALTER COLUMN "homeAmount" DROP DEFAULT;
ALTER TABLE "PaymentApplication" ALTER COLUMN "homeAmount" DROP DEFAULT;
ALTER TABLE "BillPaymentApplication" ALTER COLUMN "homeAmount" DROP DEFAULT;

-- ---------------------------------------------------------------- rules the database enforces
ALTER TABLE "Invoice" ADD CONSTRAINT invoice_home_amounts CHECK ("fxRate" > 0 AND "homeTotal" >= 0 AND "homePaid" >= 0 AND "homePaid" <= "homeTotal");
ALTER TABLE "Bill" ADD CONSTRAINT bill_home_amounts CHECK ("fxRate" > 0 AND "homeTotal" > 0 AND "homePaid" >= 0 AND "homePaid" <= "homeTotal");
ALTER TABLE "Payment" ADD CONSTRAINT payment_home_amount CHECK ("fxRate" > 0 AND "homeAmount" > 0);
ALTER TABLE "BillPayment" ADD CONSTRAINT bill_payment_home_amount CHECK ("fxRate" > 0 AND "homeAmount" > 0);
ALTER TABLE "Item" ADD CONSTRAINT item_stock CHECK ("qtyOnHand" >= 0 AND "stockValue" >= 0 AND ("reorderPoint" IS NULL OR "reorderPoint" >= 0));
ALTER TABLE "InvoiceLine" ADD CONSTRAINT invoice_line_cost CHECK ("costAmount" >= 0);
ALTER TABLE "BillLine" ADD CONSTRAINT bill_line_quantity CHECK ("quantity" IS NULL OR "quantity" > 0);
ALTER TABLE "ExpenseLine" ADD CONSTRAINT expense_line_quantity CHECK ("quantity" IS NULL OR "quantity" > 0);
ALTER TABLE "Estimate" ADD CONSTRAINT estimate_totals CHECK ("subtotal" >= 0 AND "taxTotal" >= 0 AND "total" = "subtotal" + "taxTotal");
ALTER TABLE "SalesReceipt" ADD CONSTRAINT sales_receipt_totals CHECK ("subtotal" >= 0 AND "taxTotal" >= 0 AND "total" = "subtotal" + "taxTotal" AND "total" > 0);
ALTER TABLE "CreditNote" ADD CONSTRAINT credit_note_totals CHECK ("total" = "subtotal" + "taxTotal" AND "total" > 0 AND "fxRate" > 0 AND "amountUsed" >= 0 AND "amountUsed" <= "total" AND "homeUsed" >= 0 AND "homeUsed" <= "homeTotal");
ALTER TABLE "CreditApplication" ADD CONSTRAINT credit_application_positive CHECK ("amount" > 0 AND "homeAmount" >= 0 AND "creditHome" >= 0);
ALTER TABLE "CustomerRefund" ADD CONSTRAINT customer_refund_positive CHECK ("amount" > 0 AND "homeAmount" > 0);
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT purchase_order_total CHECK ("total" > 0);
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT purchase_order_line CHECK ("quantity" > 0 AND "unitCost" >= 0 AND "amount" >= 0);
ALTER TABLE "VendorCredit" ADD CONSTRAINT vendor_credit_totals CHECK ("total" > 0 AND "fxRate" > 0 AND "amountUsed" >= 0 AND "amountUsed" <= "total" AND "homeUsed" >= 0 AND "homeUsed" <= "homeTotal");
ALTER TABLE "VendorCreditApplication" ADD CONSTRAINT vendor_credit_application_positive CHECK ("amount" > 0 AND "homeAmount" >= 0 AND "creditHome" >= 0);
ALTER TABLE "VendorRefund" ADD CONSTRAINT vendor_refund_positive CHECK ("amount" > 0 AND "homeAmount" > 0);
ALTER TABLE "RecurringTemplate" ADD CONSTRAINT recurring_schedule CHECK ("every" BETWEEN 1 AND 52 AND ("remaining" IS NULL OR "remaining" >= 0));
ALTER TABLE "BudgetLine" ADD CONSTRAINT budget_month CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "ExchangeRate" ADD CONSTRAINT exchange_rate_positive CHECK ("rate" > 0);
ALTER TABLE "FixedAsset" ADD CONSTRAINT fixed_asset_amounts CHECK ("cost" > 0 AND "salvage" >= 0 AND "salvage" < "cost" AND "lifeMonths" BETWEEN 1 AND 1200 AND "depreciated" >= 0 AND "depreciated" <= "cost" - "salvage");
ALTER TABLE "AssetDepreciation" ADD CONSTRAINT asset_depreciation_positive CHECK ("amount" > 0 AND "months" > 0);
ALTER TABLE "MileageTrip" ADD CONSTRAINT mileage_amounts CHECK ("distance" > 0 AND "rate" >= 0 AND "amount" >= 0 AND "unit" IN ('mi', 'km'));
ALTER TABLE "InventoryAdjustment" ADD CONSTRAINT inventory_adjustment_nonzero CHECK ("quantityDelta" <> 0 OR "valueDelta" <> 0);
