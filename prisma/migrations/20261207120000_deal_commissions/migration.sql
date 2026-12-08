-- CreateTable
CREATE TABLE "Deal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "leadLabel" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "propertyTitle" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "agentName" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "dealValueFils" BIGINT NOT NULL,
    "closedOn" TEXT NOT NULL,
    "commissionFils" BIGINT NOT NULL,
    "agentShareBps" INTEGER NOT NULL,
    "agentEntitlementFils" BIGINT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "createdById" TEXT NOT NULL,
    "voidedAt" DATETIME,
    "voidedById" TEXT,
    "voidReason" TEXT,
    "replacesDealId" TEXT,
    "replacementReason" TEXT,
    CONSTRAINT "Deal_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Deal_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Deal_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Deal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Deal_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Deal_replacesDealId_fkey" FOREIGN KEY ("replacesDealId") REFERENCES "Deal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DealSlot" (
    "leadId" TEXT NOT NULL PRIMARY KEY,
    "currentDealId" TEXT NOT NULL,
    CONSTRAINT "DealSlot_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DealSlot_currentDealId_fkey" FOREIGN KEY ("currentDealId") REFERENCES "Deal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CommissionEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "dealId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountFils" BIGINT NOT NULL,
    "occurredOn" TEXT NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "voidedAt" DATETIME,
    "voidedById" TEXT,
    "voidedByName" TEXT,
    "voidReason" TEXT,
    CONSTRAINT "CommissionEntry_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CommissionEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CommissionEntry_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DealMutationReceipt" (
    "actorId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "intentHash" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "entryId" TEXT,
    "sourceId" TEXT,
    "sourceVersion" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("actorId", "submissionId"),
    CONSTRAINT "DealMutationReceipt_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DealMutationReceipt_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Deal_replacesDealId_key" ON "Deal"("replacesDealId");

-- CreateIndex
CREATE INDEX "Deal_leadId_idx" ON "Deal"("leadId");

-- CreateIndex
CREATE INDEX "Deal_propertyId_idx" ON "Deal"("propertyId");

-- CreateIndex
CREATE INDEX "Deal_agentId_voidedAt_closedOn_id_idx" ON "Deal"("agentId", "voidedAt", "closedOn", "id");

-- CreateIndex
CREATE INDEX "Deal_voidedAt_closedOn_id_idx" ON "Deal"("voidedAt", "closedOn", "id");

-- CreateIndex
CREATE INDEX "Deal_createdById_idx" ON "Deal"("createdById");

-- CreateIndex
CREATE INDEX "Deal_voidedById_idx" ON "Deal"("voidedById");

-- CreateIndex
CREATE UNIQUE INDEX "DealSlot_currentDealId_key" ON "DealSlot"("currentDealId");

-- CreateIndex
CREATE INDEX "CommissionEntry_dealId_occurredOn_createdAt_id_idx" ON "CommissionEntry"("dealId", "occurredOn", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommissionEntry_createdById_idx" ON "CommissionEntry"("createdById");

-- CreateIndex
CREATE INDEX "CommissionEntry_voidedById_idx" ON "CommissionEntry"("voidedById");

-- CreateIndex
CREATE INDEX "DealMutationReceipt_dealId_idx" ON "DealMutationReceipt"("dealId");
