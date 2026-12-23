ALTER TABLE "team_placements" ALTER COLUMN "starts_on" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "team_placements" ALTER COLUMN "ends_on" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "teams" ALTER COLUMN "leader_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "letter_teacher_id" uuid;--> statement-breakpoint
ALTER TABLE "semesters" ADD CONSTRAINT "semesters_letter_teacher_id_staff_user_id_fk" FOREIGN KEY ("letter_teacher_id") REFERENCES "public"."staff"("user_id") ON DELETE set null ON UPDATE no action;