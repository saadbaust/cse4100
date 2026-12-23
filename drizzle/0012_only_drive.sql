DELETE FROM "google_connections" WHERE "purpose" <> 'drive';--> statement-breakpoint
ALTER TABLE "semesters" ALTER COLUMN "registrations_per_hour" SET DEFAULT 100;--> statement-breakpoint
ALTER TABLE "google_connections" ADD CONSTRAINT "google_connections_only_drive" CHECK ("google_connections"."purpose" = 'drive');--> statement-breakpoint
UPDATE "semesters" SET "registrations_per_hour" = 100 WHERE "registrations_per_hour" < 100 AND "archived_at" IS NULL;
