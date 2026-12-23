CREATE TABLE "drive_folders" (
	"account_id" text NOT NULL,
	"key" text NOT NULL,
	"drive_id" text NOT NULL,
	CONSTRAINT "drive_folders_account_id_key_pk" PRIMARY KEY("account_id","key")
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"semester_id" uuid NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"account_id" text NOT NULL,
	"drive_id" text NOT NULL,
	"folder_id" text NOT NULL,
	"name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_drive_id_unique" UNIQUE("drive_id")
);
--> statement-breakpoint
CREATE TABLE "google_connections" (
	"purpose" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"email" text NOT NULL,
	"encrypted_token" text NOT NULL,
	"broken_at" timestamp with time zone,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_semester" ON "files" USING btree ("semester_id","kind");