-- CreateEnum
CREATE TYPE "ConversationKind" AS ENUM ('QUICK_EDIT', 'NEW_FORM', 'FIELD');

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "kind" "ConversationKind" NOT NULL DEFAULT 'QUICK_EDIT',
ADD COLUMN     "transcript" JSONB NOT NULL DEFAULT '[]';
