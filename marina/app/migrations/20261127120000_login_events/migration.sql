-- CreateTable
CREATE TABLE "LoginEvent" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "approvalTokenHash" TEXT,
    "browserKeyHash" TEXT,
    "approvedAt" TIMESTAMP(3),
    "loggedInAt" TIMESTAMP(3),
    "notMeTokenHash" TEXT,
    "reportedAt" TIMESTAMP(3),

    CONSTRAINT "LoginEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LoginEvent_approvalTokenHash_key" ON "LoginEvent"("approvalTokenHash");
CREATE UNIQUE INDEX "LoginEvent_browserKeyHash_key" ON "LoginEvent"("browserKeyHash");
CREATE UNIQUE INDEX "LoginEvent_notMeTokenHash_key" ON "LoginEvent"("notMeTokenHash");
CREATE INDEX "LoginEvent_userId_createdAt_idx" ON "LoginEvent"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "LoginEvent" ADD CONSTRAINT "LoginEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
