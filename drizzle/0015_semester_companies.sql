ALTER TABLE "full_companies" ADD COLUMN "is_full" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "full_companies" ADD COLUMN "is_main" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "full_companies" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "full_companies" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "full_companies" ADD COLUMN "contact_name" text;--> statement-breakpoint
ALTER TABLE "full_companies" ADD COLUMN "contact_designation" text;--> statement-breakpoint
ALTER TABLE "full_companies" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "full_companies" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "full_companies" ADD CONSTRAINT "full_companies_main_is_complete" CHECK (NOT "full_companies"."is_main" OR ("full_companies"."address" IS NOT NULL AND "full_companies"."contact_name" IS NOT NULL AND "full_companies"."contact_designation" IS NOT NULL AND "full_companies"."contact_email" IS NOT NULL AND "full_companies"."contact_phone" IS NOT NULL));