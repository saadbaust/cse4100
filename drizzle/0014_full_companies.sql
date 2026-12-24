CREATE TABLE "full_companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"semester_id" uuid NOT NULL,
	"name" text NOT NULL,
	"simple_name" text NOT NULL,
	CONSTRAINT "full_companies_once" UNIQUE("semester_id","simple_name")
);
--> statement-breakpoint
ALTER TABLE "full_companies" ADD CONSTRAINT "full_companies_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;