CREATE TYPE "public"."team_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"website" text,
	"address" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "course_access" (
	"semester_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_access_semester_id_user_id_pk" PRIMARY KEY("semester_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "student_locks" (
	"semester_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	CONSTRAINT "student_locks_semester_id_student_id_pk" PRIMARY KEY("semester_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"team_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	CONSTRAINT "team_members_team_id_student_id_pk" PRIMARY KEY("team_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "team_placements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"company_id" uuid,
	"company_name" text NOT NULL,
	"website" text,
	"address" text NOT NULL,
	"contact_name" text NOT NULL,
	"contact_designation" text NOT NULL,
	"contact_email" text NOT NULL,
	"contact_phone" text NOT NULL,
	"type_of_work" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_placements_dates_in_order" CHECK ("team_placements"."ends_on" >= "team_placements"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"semester_id" uuid NOT NULL,
	"leader_user_id" uuid NOT NULL,
	"leader_student_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"can_take_more" boolean NOT NULL,
	"status" "team_status" DEFAULT 'pending' NOT NULL,
	"submitted_email" text NOT NULL,
	"submitted_ip" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_one_per_account" UNIQUE("semester_id","leader_user_id")
);
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "team_id" uuid;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "registration_paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "registration_resumed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "course_access" ADD CONSTRAINT "course_access_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_access" ADD CONSTRAINT "course_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_locks" ADD CONSTRAINT "student_locks_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_locks" ADD CONSTRAINT "student_locks_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_locks" ADD CONSTRAINT "student_locks_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_placements" ADD CONSTRAINT "team_placements_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_placements" ADD CONSTRAINT "team_placements_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_leader_user_id_users_id_fk" FOREIGN KEY ("leader_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_leader_student_id_students_id_fk" FOREIGN KEY ("leader_student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "team_members_student" ON "team_members" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_placements_one_active" ON "team_placements" USING btree ("team_id") WHERE "team_placements"."is_active";--> statement-breakpoint
CREATE INDEX "teams_semester" ON "teams" USING btree ("semester_id","created_at");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "files_one_id_card_per_team" ON "files" USING btree ("team_id") WHERE "files"."kind" = 'id-card';