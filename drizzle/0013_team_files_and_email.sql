ALTER TABLE "files" ADD COLUMN "slot" integer;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "email_subject" text;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "email_body" text;--> statement-breakpoint
CREATE UNIQUE INDEX "files_one_per_place" ON "files" USING btree ("team_id","kind","slot") WHERE "files"."checked_at" IS NOT NULL;