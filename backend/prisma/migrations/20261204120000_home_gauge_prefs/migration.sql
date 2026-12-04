-- AlterTable
ALTER TABLE "profiles" ADD COLUMN "homeGaugeCenter" TEXT NOT NULL DEFAULT 'KCAL',
ADD COLUMN "homeLegend" TEXT[] DEFAULT ARRAY['protein', 'carbs', 'fat', 'burned']::TEXT[];
