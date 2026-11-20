-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('PLANNED', 'LOGGED', 'SKIPPED');

-- CreateTable
CREATE TABLE "meal_plan_entries" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "type" "MealType" NOT NULL,
    "items" JSONB NOT NULL,
    "note" TEXT,
    "status" "PlanStatus" NOT NULL DEFAULT 'PLANNED',
    "loggedMealId" UUID,
    "batchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_plan_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "meal_plan_entries_userId_date_idx" ON "meal_plan_entries"("userId", "date");

-- CreateIndex
CREATE INDEX "meal_plan_entries_loggedMealId_idx" ON "meal_plan_entries"("loggedMealId");

-- AddForeignKey
ALTER TABLE "meal_plan_entries" ADD CONSTRAINT "meal_plan_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plan_entries" ADD CONSTRAINT "meal_plan_entries_loggedMealId_fkey" FOREIGN KEY ("loggedMealId") REFERENCES "meals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
