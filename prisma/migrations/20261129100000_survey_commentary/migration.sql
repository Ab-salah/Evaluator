-- The team's observations and priority actions per survey wave, shown and printed with the report.
-- AlterTable
ALTER TABLE "SurveyWave" ADD COLUMN     "commentary" JSONB,
ADD COLUMN     "commentaryAt" TIMESTAMP(3),
ADD COLUMN     "commentaryBy" TEXT;

