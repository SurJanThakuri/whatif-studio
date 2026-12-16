-- CreateEnum
CREATE TYPE "VariableDataType" AS ENUM ('MONEY', 'DECIMAL', 'INTEGER', 'PERCENT', 'BOOLEAN', 'DATE', 'TEXT');

-- CreateEnum
CREATE TYPE "VariableSourceKind" AS ENUM ('USER', 'AI_SUGGESTED', 'TEMPLATE_DEFAULT');

-- CreateEnum
CREATE TYPE "AssumptionStatus" AS ENUM ('CONFIRMED', 'ESTIMATE', 'ASSUMPTION', 'UNKNOWN');

-- CreateTable
CREATE TABLE "decision_variables" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "group_name" TEXT NOT NULL DEFAULT 'General',
    "data_type" "VariableDataType" NOT NULL,
    "unit" TEXT,
    "currency_code" TEXT,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "per_option" BOOLEAN NOT NULL DEFAULT false,
    "min_value" TEXT,
    "max_value" TEXT,
    "missing_warning" TEXT,
    "source_kind" "VariableSourceKind" NOT NULL DEFAULT 'USER',
    "sort_order" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "archived_at" TIMESTAMP(3),

    CONSTRAINT "decision_variables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_assumptions" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "variable_id" UUID NOT NULL,
    "option_id" UUID,
    "scenario_id" UUID,
    "status" "AssumptionStatus" NOT NULL,
    "value_json" JSONB,
    "source_description" TEXT,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "decision_assumptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "decision_variables_decision_space_id_sort_order_idx" ON "decision_variables"("decision_space_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "decision_variables_decision_space_id_key_key" ON "decision_variables"("decision_space_id", "key");

-- CreateIndex
CREATE INDEX "decision_assumptions_decision_space_id_idx" ON "decision_assumptions"("decision_space_id");

-- CreateIndex
CREATE INDEX "decision_assumptions_variable_id_idx" ON "decision_assumptions"("variable_id");

-- AddForeignKey
ALTER TABLE "decision_variables" ADD CONSTRAINT "decision_variables_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_assumptions" ADD CONSTRAINT "decision_assumptions_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_assumptions" ADD CONSTRAINT "decision_assumptions_variable_id_fkey" FOREIGN KEY ("variable_id") REFERENCES "decision_variables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_assumptions" ADD CONSTRAINT "decision_assumptions_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "decision_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One baseline value per variable (and per option for per-option variables). Scenario overrides (M06) are
-- excluded by the predicate; the zero UUID stands in for "no option" so NULLs compare equal.
CREATE UNIQUE INDEX "decision_assumptions_baseline_key"
  ON "decision_assumptions" ("variable_id", COALESCE("option_id", '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE "scenario_id" IS NULL;

-- Unknown is distinct from zero: UNKNOWN has no value, every other status must have one.
ALTER TABLE "decision_assumptions"
  ADD CONSTRAINT "decision_assumptions_unknown_has_no_value"
  CHECK (("status" = 'UNKNOWN') = ("value_json" IS NULL));
