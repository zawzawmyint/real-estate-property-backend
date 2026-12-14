-- CreateTable
CREATE TABLE "DocumentDecision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "requestId" TEXT NOT NULL REFERENCES "DocumentRequest" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "versionId" TEXT NOT NULL REFERENCES "DocumentVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "actorId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DocumentDecision_requestId_createdAt_idx" ON "DocumentDecision" ("requestId", "createdAt");

CREATE TABLE "Document" (
    "archivedAt" DATETIME,
    "withdrawnAt" DATETIME,
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT,
    "leadId" TEXT,
    "dealId" TEXT,
    "type" TEXT NOT NULL,
    "label" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (("clientId" IS NULL) <> ("leadId" IS NULL)),
    CHECK ("dealId" IS NULL OR "leadId" IS NOT NULL),
    CONSTRAINT "Document_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ClientUser" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Document_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Document_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DocumentVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "uploaderRole" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentVersion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DocumentFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "versionId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    CONSTRAINT "DocumentFile_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DocumentRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "linkRevision" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT,
    "message" TEXT,
    "dueDate" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'awaiting_upload',
    "rejectionReason" TEXT,
    "submissionId" TEXT,
    "remindedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" DATETIME,
    CONSTRAINT "DocumentRequest_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DocumentRequest_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "DocumentVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DocumentAccessGrant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "versionId" TEXT NOT NULL,
    "requestId" TEXT,
    "leadId" TEXT NOT NULL,
    "linkRevision" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME,
    "revision" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "DocumentAccessGrant_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DocumentAccessGrant_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "DocumentRequest" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DocumentAccessGrant_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DocumentReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "digest" TEXT NOT NULL,
    "resultIds" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "Document_clientId_createdAt_id_idx" ON "Document"("clientId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Document_leadId_createdAt_id_idx" ON "Document"("leadId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_documentId_revision_key" ON "DocumentVersion"("documentId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentFile_key_key" ON "DocumentFile"("key");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentFile_versionId_ordinal_key" ON "DocumentFile"("versionId", "ordinal");

-- CreateIndex
CREATE INDEX "DocumentRequest_leadId_linkRevision_status_idx" ON "DocumentRequest"("leadId", "linkRevision", "status");

-- CreateIndex
CREATE INDEX "DocumentRequest_linkRevision_createdAt_id_idx" ON "DocumentRequest"("linkRevision", "createdAt", "id");

-- CreateIndex
CREATE INDEX "DocumentAccessGrant_leadId_linkRevision_revokedAt_idx" ON "DocumentAccessGrant"("leadId", "linkRevision", "revokedAt");

-- CreateIndex
CREATE INDEX "DocumentAccessGrant_versionId_revokedAt_idx" ON "DocumentAccessGrant"("versionId", "revokedAt");


CREATE UNIQUE INDEX "DocumentAccessGrant_current_submission" ON "DocumentAccessGrant" ("requestId") WHERE "revokedAt" IS NULL AND "requestId" IS NOT NULL;
CREATE UNIQUE INDEX "DocumentAccessGrant_current_share" ON "DocumentAccessGrant" ("versionId","linkRevision") WHERE "revokedAt" IS NULL AND "requestId" IS NULL;
