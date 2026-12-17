-- CreateEnum
CREATE TYPE "ActionStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "decision_outcomes" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "selected_option_id" UUID NOT NULL,
    "rationale" TEXT NOT NULL DEFAULT '',
    "confidence" INTEGER,
    "decided_at" DATE NOT NULL,
    "review_at" DATE,
    "basis_scenario_id" UUID,
    "basis_run_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "superseded_at" TIMESTAMP(3),

    CONSTRAINT "decision_outcomes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_items" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "due_at" DATE,
    "status" "ActionStatus" NOT NULL DEFAULT 'TODO',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "action_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_reviews" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "outcome_id" UUID,
    "reviewed_at" DATE NOT NULL,
    "narrative" TEXT NOT NULL DEFAULT '',
    "actual_values" JSONB NOT NULL,
    "what_went_well" TEXT NOT NULL DEFAULT '',
    "what_changed" TEXT NOT NULL DEFAULT '',
    "lessons_learned" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "decision_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "decision_outcomes_decision_space_id_superseded_at_idx" ON "decision_outcomes"("decision_space_id", "superseded_at");

-- CreateIndex
CREATE INDEX "action_items_decision_space_id_status_idx" ON "action_items"("decision_space_id", "status");

-- CreateIndex
CREATE INDEX "decision_reviews_decision_space_id_reviewed_at_idx" ON "decision_reviews"("decision_space_id", "reviewed_at" DESC);

-- AddForeignKey
ALTER TABLE "decision_outcomes" ADD CONSTRAINT "decision_outcomes_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_outcomes" ADD CONSTRAINT "decision_outcomes_selected_option_id_fkey" FOREIGN KEY ("selected_option_id") REFERENCES "decision_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_reviews" ADD CONSTRAINT "decision_reviews_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_reviews" ADD CONSTRAINT "decision_reviews_outcome_id_fkey" FOREIGN KEY ("outcome_id") REFERENCES "decision_outcomes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- At most one current (not superseded) outcome per decision.
CREATE UNIQUE INDEX "decision_outcomes_current_uniq" ON "decision_outcomes" ("decision_space_id") WHERE "superseded_at" IS NULL;

-- Confidence is a 1–5 self-report.
ALTER TABLE "decision_outcomes" ADD CONSTRAINT "decision_outcomes_confidence_range" CHECK ("confidence" IS NULL OR ("confidence" BETWEEN 1 AND 5));
