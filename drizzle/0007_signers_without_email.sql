ALTER TABLE "email_claims" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_teams" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_templates" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "emails" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "email_claims" CASCADE;--> statement-breakpoint
DROP TABLE "email_teams" CASCADE;--> statement-breakpoint
DROP TABLE "email_templates" CASCADE;--> statement-breakpoint
DROP TABLE "emails" CASCADE;--> statement-breakpoint
ALTER TABLE "team_placements" DROP CONSTRAINT "team_placements_steps_in_order";--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "head_name" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "head_title" text;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "letter_teacher" text;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "letter_teacher_title" text;--> statement-breakpoint
ALTER TABLE "team_placements" DROP COLUMN "last_email_at";--> statement-breakpoint
ALTER TABLE "team_placements" ADD CONSTRAINT "team_placements_steps_in_order" CHECK ((coalesce("team_placements"."confirmed_at", "team_placements"."declined_at") IS NULL OR "team_placements"."emailed_at" IS NOT NULL)
        AND ("team_placements"."documents_ready_at" IS NULL OR "team_placements"."confirmed_at" IS NOT NULL)
        AND ("team_placements"."collected_at" IS NULL OR "team_placements"."documents_ready_at" IS NOT NULL));