-- CreateEnum
CREATE TYPE "ScenarioStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "scenarios" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "ScenarioStatus" NOT NULL DEFAULT 'ACTIVE',
    "copied_from_scenario_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "archived_at" TIMESTAMP(3),

    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scenarios_decision_space_id_status_idx" ON "scenarios"("decision_space_id", "status");

-- AddForeignKey
ALTER TABLE "decision_assumptions" ADD CONSTRAINT "decision_assumptions_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenario_snapshots" ADD CONSTRAINT "scenario_snapshots_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One override row per (scenario, variable, option); option NULL = decision-wide value.
CREATE UNIQUE INDEX "decision_assumptions_scenario_override_uniq"
  ON "decision_assumptions" ("scenario_id", "variable_id", COALESCE("option_id", '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE "scenario_id" IS NOT NULL;
