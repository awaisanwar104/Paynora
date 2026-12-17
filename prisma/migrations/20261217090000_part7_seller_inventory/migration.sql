-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "barcode" TEXT,
ADD COLUMN     "brand" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "condition" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "minPrice" BIGINT,
ADD COLUMN     "nicknames" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "purchaseDate" DATE,
ADD COLUMN     "reservedFor" TEXT,
ADD COLUMN     "reservedUntil" DATE,
ADD COLUMN     "retailPrice" BIGINT,
ADD COLUMN     "supplierName" TEXT;

-- CreateTable
CREATE TABLE "SalesChannel" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#3B3FD8',
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "feeBasisPoints" INTEGER NOT NULL DEFAULT 0,
    "feeFixed" BIGINT NOT NULL DEFAULT 0,
    "depositAccountId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemListing" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "url" TEXT,
    "listedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelSale" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "soldAt" TIMESTAMP(3) NOT NULL,
    "quantity" BIGINT NOT NULL,
    "price" BIGINT NOT NULL,
    "shippingCharged" BIGINT NOT NULL DEFAULT 0,
    "fees" BIGINT NOT NULL DEFAULT 0,
    "shippingCost" BIGINT NOT NULL DEFAULT 0,
    "cost" BIGINT NOT NULL DEFAULT 0,
    "buyer" TEXT,
    "orderNumber" TEXT,
    "note" TEXT,
    "depositAccountId" TEXT NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'POSTED',
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelSale_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesChannel_companyId_name_key" ON "SalesChannel"("companyId", "name");

-- CreateIndex
CREATE INDEX "ItemListing_channelId_idx" ON "ItemListing"("channelId");

-- CreateIndex
CREATE UNIQUE INDEX "ItemListing_itemId_channelId_key" ON "ItemListing"("itemId", "channelId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelSale_journalEntryId_key" ON "ChannelSale"("journalEntryId");

-- CreateIndex
CREATE INDEX "ChannelSale_companyId_soldAt_idx" ON "ChannelSale"("companyId", "soldAt");

-- CreateIndex
CREATE INDEX "ChannelSale_channelId_soldAt_idx" ON "ChannelSale"("channelId", "soldAt");

-- CreateIndex
CREATE INDEX "ChannelSale_itemId_idx" ON "ChannelSale"("itemId");

-- AddForeignKey
ALTER TABLE "SalesChannel" ADD CONSTRAINT "SalesChannel_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesChannel" ADD CONSTRAINT "SalesChannel_depositAccountId_fkey" FOREIGN KEY ("depositAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemListing" ADD CONSTRAINT "ItemListing_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemListing" ADD CONSTRAINT "ItemListing_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SalesChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelSale" ADD CONSTRAINT "ChannelSale_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelSale" ADD CONSTRAINT "ChannelSale_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelSale" ADD CONSTRAINT "ChannelSale_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SalesChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelSale" ADD CONSTRAINT "ChannelSale_depositAccountId_fkey" FOREIGN KEY ("depositAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

