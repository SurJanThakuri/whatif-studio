-- CreateEnum
CREATE TYPE "SnapshotStatus" AS ENUM ('SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "scenario_snapshots" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "scenario_id" UUID,
    "option_id" UUID,
    "run_id" UUID NOT NULL,
    "model_id" TEXT NOT NULL,
    "model_version" TEXT NOT NULL,
    "engine_version" TEXT NOT NULL,
    "template_id" TEXT,
    "template_version" TEXT,
    "currency" TEXT,
    "input_payload" JSONB NOT NULL,
    "input_hash" TEXT NOT NULL,
    "result_json" JSONB,
    "warnings_json" JSONB NOT NULL,
    "explanation_json" JSONB NOT NULL,
    "units_json" JSONB NOT NULL,
    "context_json" JSONB NOT NULL,
    "status" "SnapshotStatus" NOT NULL DEFAULT 'SUCCEEDED',
    "error_code" TEXT,
    "calculated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scenario_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scenario_snapshots_decision_space_id_calculated_at_idx" ON "scenario_snapshots"("decision_space_id", "calculated_at" DESC);

-- CreateIndex
CREATE INDEX "scenario_snapshots_run_id_idx" ON "scenario_snapshots"("run_id");

-- AddForeignKey
ALTER TABLE "scenario_snapshots" ADD CONSTRAINT "scenario_snapshots_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Snapshots are immutable: any UPDATE is rejected. DELETE is still allowed so that purging a decision (or an
-- account) can cascade; application code never deletes snapshots.
CREATE FUNCTION scenario_snapshots_reject_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'scenario_snapshots rows are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER scenario_snapshots_immutable
  BEFORE UPDATE ON "scenario_snapshots"
  FOR EACH ROW EXECUTE FUNCTION scenario_snapshots_reject_update();
