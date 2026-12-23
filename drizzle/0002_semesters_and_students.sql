CREATE TYPE "public"."registration_switch" AS ENUM('by-date', 'open', 'closed');--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mime_type" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "important_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"semester_id" uuid NOT NULL,
	"label" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "semester_teachers" (
	"semester_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "semester_teachers_semester_id_user_id_pk" PRIMARY KEY("semester_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "semesters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"course_code" text NOT NULL,
	"registration_opens_at" timestamp with time zone,
	"registration_closes_at" timestamp with time zone,
	"registration_switch" "registration_switch" DEFAULT 'by-date' NOT NULL,
	"registrations_per_hour" integer DEFAULT 30 NOT NULL,
	"documents_due_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "semesters_name_unique" UNIQUE("name"),
	CONSTRAINT "semesters_dates_in_order" CHECK ("semesters"."registration_closes_at" > "semesters"."registration_opens_at"),
	CONSTRAINT "semesters_registrations_per_hour" CHECK ("semesters"."registrations_per_hour" BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"semester_id" uuid NOT NULL,
	"student_id" text NOT NULL,
	"name" text NOT NULL,
	"section" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "students_once_per_semester" UNIQUE("semester_id","student_id")
);
--> statement-breakpoint
ALTER TABLE "activity_log" ADD COLUMN "semester_id" uuid;--> statement-breakpoint
ALTER TABLE "activity_log" ADD COLUMN "detail" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "logo_id" uuid;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "banner_id" uuid;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "designation" text;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "show_phone" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "important_dates" ADD CONSTRAINT "important_dates_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semester_teachers" ADD CONSTRAINT "semester_teachers_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semester_teachers" ADD CONSTRAINT "semester_teachers_user_id_staff_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."staff"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "important_dates_semester" ON "important_dates" USING btree ("semester_id","at");--> statement-breakpoint
CREATE INDEX "semester_teachers_user" ON "semester_teachers" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_logo_id_assets_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_banner_id_assets_id_fk" FOREIGN KEY ("banner_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;