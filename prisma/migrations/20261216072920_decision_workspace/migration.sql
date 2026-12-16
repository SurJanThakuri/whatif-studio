-- CreateEnum
CREATE TYPE "DecisionCategory" AS ENUM ('CAREER', 'EDUCATION', 'PURCHASE', 'CUSTOM');

-- CreateEnum
CREATE TYPE "DecisionStatus" AS ENUM ('DRAFT', 'ACTIVE', 'DECIDED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FactorType" AS ENUM ('NUMERIC', 'QUALITATIVE', 'BOOLEAN', 'DATE', 'TEXT');

-- CreateEnum
CREATE TYPE "FactorDirection" AS ENUM ('HIGHER_IS_BETTER', 'LOWER_IS_BETTER');

-- CreateTable
CREATE TABLE "decision_spaces" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" "DecisionCategory" NOT NULL,
    "status" "DecisionStatus" NOT NULL DEFAULT 'DRAFT',
    "status_before_archive" "DecisionStatus",
    "target_decision_date" DATE,
    "review_at" DATE,
    "template_id" TEXT,
    "template_version" TEXT,
    "selected_option_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "archived_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "decision_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_options" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "sort_order" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "archived_at" TIMESTAMP(3),

    CONSTRAINT "decision_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_factors" (
    "id" UUID NOT NULL,
    "decision_space_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "factor_type" "FactorType" NOT NULL DEFAULT 'QUALITATIVE',
    "weight" INTEGER,
    "direction" "FactorDirection",
    "sort_order" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "decision_factors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "decision_spaces_owner_user_id_deleted_at_updated_at_idx" ON "decision_spaces"("owner_user_id", "deleted_at", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "decision_options_decision_space_id_sort_order_idx" ON "decision_options"("decision_space_id", "sort_order");

-- CreateIndex
CREATE INDEX "decision_factors_decision_space_id_sort_order_idx" ON "decision_factors"("decision_space_id", "sort_order");

-- AddForeignKey
ALTER TABLE "decision_spaces" ADD CONSTRAINT "decision_spaces_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_options" ADD CONSTRAINT "decision_options_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_factors" ADD CONSTRAINT "decision_factors_decision_space_id_fkey" FOREIGN KEY ("decision_space_id") REFERENCES "decision_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
