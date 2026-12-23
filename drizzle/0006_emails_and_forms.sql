CREATE TABLE "email_claims" (
	"claim" text PRIMARY KEY NOT NULL,
	"email_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_teams" (
	"email_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"placement_id" uuid,
	CONSTRAINT "email_teams_email_id_team_id_pk" PRIMARY KEY("email_id","team_id")
);
--> statement-breakpoint
CREATE TABLE "email_templates" (
	"semester_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_templates_semester_id_kind_pk" PRIMARY KEY("semester_id","kind")
);
--> statement-breakpoint
CREATE TABLE "emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"semester_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"recipients" text[] NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"state" text NOT NULL,
	"problem" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form_files" (
	"semester_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"mime_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_files_semester_id_kind_pk" PRIMARY KEY("semester_id","kind")
);
--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "pad_top_margin_mm" integer;--> statement-breakpoint
ALTER TABLE "team_placements" ADD COLUMN "emailed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "team_placements" ADD COLUMN "last_email_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "team_placements" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "team_placements" ADD COLUMN "declined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "team_placements" ADD COLUMN "documents_ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "team_placements" ADD COLUMN "collected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "email_claims" ADD CONSTRAINT "email_claims_email_id_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."emails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_teams" ADD CONSTRAINT "email_teams_email_id_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."emails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_teams" ADD CONSTRAINT "email_teams_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_teams" ADD CONSTRAINT "email_teams_placement_id_team_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."team_placements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_files" ADD CONSTRAINT "form_files_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_teams_team" ON "email_teams" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "emails_semester" ON "emails" USING btree ("semester_id");--> statement-breakpoint
ALTER TABLE "semesters" ADD CONSTRAINT "semesters_pad_top_margin" CHECK ("semesters"."pad_top_margin_mm" BETWEEN 0 AND 150);--> statement-breakpoint
ALTER TABLE "team_placements" ADD CONSTRAINT "team_placements_steps_in_order" CHECK (("team_placements"."emailed_at" IS NULL OR "team_placements"."verified_at" IS NOT NULL)
        AND ("team_placements"."emailed_at" IS NULL) = ("team_placements"."last_email_at" IS NULL)
        AND (coalesce("team_placements"."confirmed_at", "team_placements"."declined_at") IS NULL OR "team_placements"."emailed_at" IS NOT NULL)
        AND ("team_placements"."documents_ready_at" IS NULL OR "team_placements"."confirmed_at" IS NOT NULL)
        AND ("team_placements"."collected_at" IS NULL OR "team_placements"."documents_ready_at" IS NOT NULL));