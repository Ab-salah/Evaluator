-- Reseller survey: waves, one response per shop per wave, and per-operator answers.
-- CreateEnum
CREATE TYPE "WaveStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateTable
CREATE TABLE "SurveyWave" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "startsOn" TIMESTAMP(3) NOT NULL,
    "endsOn" TIMESTAMP(3),
    "status" "WaveStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SurveyWave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyResponse" (
    "id" TEXT NOT NULL,
    "waveId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedById" TEXT,
    "signBoard" TEXT NOT NULL,
    "mostSold" TEXT,
    "mostSoldReason" TEXT,
    "wantsHomeSign" TEXT,
    "declineCause" TEXT,
    "helpSellMore" TEXT,
    "voice" TEXT,
    "source" TEXT NOT NULL DEFAULT 'APP',
    "importKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SurveyResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyOperator" (
    "id" TEXT NOT NULL,
    "responseId" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "branding" TEXT NOT NULL,
    "simAvailable" BOOLEAN NOT NULL,
    "mrs" TEXT,
    "coverage" TEXT,

    CONSTRAINT "SurveyOperator_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SurveyWave_name_key" ON "SurveyWave"("name");

-- CreateIndex
CREATE INDEX "SurveyWave_startsOn_idx" ON "SurveyWave"("startsOn");

-- CreateIndex
CREATE INDEX "SurveyResponse_waveId_area_idx" ON "SurveyResponse"("waveId", "area");

-- CreateIndex
CREATE INDEX "SurveyResponse_shopId_idx" ON "SurveyResponse"("shopId");

-- CreateIndex
CREATE INDEX "SurveyResponse_submittedById_idx" ON "SurveyResponse"("submittedById");

-- CreateIndex
CREATE INDEX "SurveyResponse_importKey_idx" ON "SurveyResponse"("importKey");

-- CreateIndex
CREATE UNIQUE INDEX "SurveyResponse_waveId_shopId_key" ON "SurveyResponse"("waveId", "shopId");

-- CreateIndex
CREATE INDEX "SurveyOperator_operator_idx" ON "SurveyOperator"("operator");

-- CreateIndex
CREATE UNIQUE INDEX "SurveyOperator_responseId_operator_key" ON "SurveyOperator"("responseId", "operator");

-- AddForeignKey
ALTER TABLE "SurveyResponse" ADD CONSTRAINT "SurveyResponse_waveId_fkey" FOREIGN KEY ("waveId") REFERENCES "SurveyWave"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyResponse" ADD CONSTRAINT "SurveyResponse_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyResponse" ADD CONSTRAINT "SurveyResponse_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyOperator" ADD CONSTRAINT "SurveyOperator_responseId_fkey" FOREIGN KEY ("responseId") REFERENCES "SurveyResponse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

