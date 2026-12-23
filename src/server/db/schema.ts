import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });

const time = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => time("created_at").notNull().defaultNow();
const updatedAt = () =>
  time("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** The logo and the banner. A new image gets a new ID, so browsers can keep old ones forever. */
export const assets = pgTable("assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  mimeType: text("mime_type").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  data: bytes("data").notNull(),
  createdAt: createdAt(),
});

/** One row only. It is created by the running app, never by a migration. */
export const appSettings = pgTable(
  "app_settings",
  {
    id: boolean("id").primaryKey().default(true),
    appTitle: text("app_title"),
    departmentName: text("department_name"),
    logoId: uuid("logo_id").references(() => assets.id),
    bannerId: uuid("banner_id").references(() => assets.id),
    /** Random. Login cookies are signed with a key made from this and the database password. */
    sessionSecret: text("session_secret"),
    /** Hash of the cookie held by the browser that is doing the setup. */
    setupTokenHash: text("setup_token_hash"),
    recoveryCodeHash: text("recovery_code_hash"),
    setupCompletedAt: time("setup_completed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [check("app_settings_one_row", sql`${table.id}`)],
);

/** One row only. */
export const googleCredentials = pgTable(
  "google_credentials",
  {
    id: boolean("id").primaryKey().default(true),
    clientId: text("client_id").notNull(),
    encryptedSecret: text("encrypted_secret").notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [check("google_credentials_one_row", sql`${table.id}`)],
);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Google's permanent ID. Empty until a person added by email signs in. */
  googleId: text("google_id").unique(),
  /** Always lower case. */
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  blockedAt: time("blocked_at"),
  lastSignInAt: time("last_sign_in_at"),
  createdAt: createdAt(),
});

/** Super admins and course teachers. */
export const staff = pgTable("staff", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  /** Shown on the home page. Empty means: use the name from Google. */
  displayName: text("display_name"),
  designation: text("designation"),
  phone: text("phone"),
  showPhone: boolean("show_phone").notNull().default(false),
  createdAt: createdAt(),
});

export const registrationSwitch = pgEnum("registration_switch", ["by-date", "open", "closed"]);

export const semesters = pgTable(
  "semesters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    /** Leaders type this to register. Never show it on a public page. */
    courseCode: text("course_code").notNull(),
    registrationOpensAt: time("registration_opens_at"),
    registrationClosesAt: time("registration_closes_at"),
    registrationSwitch: registrationSwitch("registration_switch").notNull().default("by-date"),
    registrationsPerHour: integer("registrations_per_hour").notNull().default(30),
    documentsDueAt: time("documents_due_at"),
    archivedAt: time("archived_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("semesters_dates_in_order", sql`${table.registrationClosesAt} > ${table.registrationOpensAt}`),
    check("semesters_registrations_per_hour", sql`${table.registrationsPerHour} BETWEEN 1 AND 1000`),
  ],
);

export const semesterTeachers = pgTable(
  "semester_teachers",
  {
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => staff.userId, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.semesterId, table.userId] }), index("semester_teachers_user").on(table.userId)],
);

/** Extra dates for the home page, such as the presentation day. */
export const importantDates = pgTable(
  "important_dates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    at: time("at").notNull(),
  },
  (table) => [index("important_dates_semester").on(table.semesterId, table.at)],
);

export const students = pgTable(
  "students",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id, { onDelete: "restrict" }),
    studentId: text("student_id").notNull(),
    name: text("name").notNull(),
    section: text("section"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [unique("students_once_per_semester").on(table.semesterId, table.studentId)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull(),
  startedAt: time("started_at").notNull().defaultNow(),
});

/** Never put phone numbers, secrets or file addresses in here. */
export const activityLog = pgTable(
  "activity_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: time("at").notNull().defaultNow(),
    userId: uuid("user_id").references(() => users.id),
    semesterId: uuid("semester_id").references(() => semesters.id),
    action: text("action").notNull(),
    /** What it was about, such as a student ID or a person's name. */
    detail: text("detail"),
  },
  (table) => [index("activity_log_at").on(table.at)],
);

/** The Google account that keeps the files. Email gets its own row later. */
export const googleConnections = pgTable("google_connections", {
  purpose: text("purpose", { enum: ["drive", "email"] }).primaryKey(),
  /** Google's own ID for the account, because an email address can change. */
  accountId: text("account_id").notNull(),
  email: text("email").notNull(),
  encryptedToken: text("encrypted_token").notNull(),
  /** Set when Google refuses the saved permission. The super admin has to connect again. */
  brokenAt: time("broken_at"),
  connectedAt: time("connected_at").notNull().defaultNow(),
});

/** Folders the app made. The key says what a folder is for, so that each is made only once. */
export const driveFolders = pgTable(
  "drive_folders",
  {
    accountId: text("account_id").notNull(),
    key: text("key").notNull(),
    driveId: text("drive_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.key] })],
);

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", { enum: ["test"] }).notNull(),
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    accountId: text("account_id").notNull(),
    driveId: text("drive_id").notNull().unique(),
    folderId: text("folder_id").notNull(),
    name: text("name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    /** Empty while the browser is still sending the file. */
    checkedAt: time("checked_at"),
    createdAt: createdAt(),
  },
  (table) => [index("files_semester").on(table.semesterId, table.kind)],
);
