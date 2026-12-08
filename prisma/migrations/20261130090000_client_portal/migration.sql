-- CreateTable
CREATE TABLE "ClientUser" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ClientSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "expiresAt" DATETIME NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    CONSTRAINT "ClientSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ClientUser" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClientAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" DATETIME,
    "refreshTokenExpiresAt" DATETIME,
    "scope" TEXT,
    "password" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ClientAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ClientUser" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClientVerification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ClientSavedProperty" (
    "clientId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "savedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("clientId", "propertyId"),
    CONSTRAINT "ClientSavedProperty_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ClientUser" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientSavedProperty_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClientLeadInvitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "issuerId" TEXT NOT NULL,
    "leadVersion" INTEGER NOT NULL,
    "tokenDigest" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "sentAt" DATETIME,
    "acceptedAt" DATETIME,
    "revokedAt" DATETIME,
    "supersededAt" DATETIME,
    CONSTRAINT "ClientLeadInvitation_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientLeadInvitation_issuerId_fkey" FOREIGN KEY ("issuerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClientLeadLink" (
    "leadId" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "acceptedInvitationId" TEXT NOT NULL,
    "linkedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientLeadLink_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientLeadLink_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ClientUser" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientLeadLink_acceptedInvitationId_fkey" FOREIGN KEY ("acceptedInvitationId") REFERENCES "ClientLeadInvitation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientUser_email_key" ON "ClientUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "ClientSession_token_key" ON "ClientSession"("token");

-- CreateIndex
CREATE INDEX "ClientSession_userId_idx" ON "ClientSession"("userId");

-- CreateIndex
CREATE INDEX "ClientAccount_userId_idx" ON "ClientAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientAccount_providerId_accountId_key" ON "ClientAccount"("providerId", "accountId");

-- CreateIndex
CREATE INDEX "ClientVerification_identifier_idx" ON "ClientVerification"("identifier");

-- CreateIndex
CREATE INDEX "ClientSavedProperty_clientId_savedAt_propertyId_idx" ON "ClientSavedProperty"("clientId", "savedAt", "propertyId");

-- CreateIndex
CREATE INDEX "ClientSavedProperty_propertyId_idx" ON "ClientSavedProperty"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientLeadInvitation_tokenDigest_key" ON "ClientLeadInvitation"("tokenDigest");

-- CreateIndex
CREATE INDEX "ClientLeadInvitation_leadId_status_createdAt_idx" ON "ClientLeadInvitation"("leadId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ClientLeadInvitation_issuerId_idx" ON "ClientLeadInvitation"("issuerId");

-- CreateIndex
CREATE INDEX "ClientLeadInvitation_expiresAt_idx" ON "ClientLeadInvitation"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClientLeadLink_acceptedInvitationId_key" ON "ClientLeadLink"("acceptedInvitationId");

-- CreateIndex
CREATE INDEX "ClientLeadLink_clientId_idx" ON "ClientLeadLink"("clientId");
