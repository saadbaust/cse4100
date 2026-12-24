import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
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
    /** Signs the letters of all semesters. */
    headName: text("head_name"),
    headTitle: text("head_title"),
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

/** Super admins, admins and course teachers. */
export const staff = pgTable("staff", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  /** Can do everything except deciding who is super admin. */
  isAdmin: boolean("is_admin").notNull().default(false),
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
    registrationsPerHour: integer("registrations_per_hour").notNull().default(100),
    /** Set when too many registrations arrive in an hour. A super admin has to look and resume. */
    registrationPausedAt: time("registration_paused_at"),
    /** Registrations before this moment do not count towards the hourly limit. */
    registrationResumedAt: time("registration_resumed_at"),
    documentsDueAt: time("documents_due_at"),
    /** Who signs the letter. Empty means: the first course teacher assigned to the semester. */
    letterTeacherId: uuid("letter_teacher_id").references((): AnyPgColumn => staff.userId, { onDelete: "set null" }),
    /** Typed before people could be chosen from the list. Used only until someone is chosen. */
    letterTeacher: text("letter_teacher"),
    letterTeacherTitle: text("letter_teacher_title"),
    /** The email to the companies, with words such as {{company}}. Empty means: the first text of the app. */
    emailSubject: text("email_subject"),
    emailBody: text("email_body"),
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

/**
 * The companies of a semester that a teacher has marked. Main companies are offered to the leaders, with their details.
 * Full ones take no more teams. All other companies exist only in the forms of the teams.
 * The table was first made for full companies only, so it has their name.
 */
export const semesterCompanies = pgTable(
  "full_companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Without capitals, spaces and endings such as "Ltd.", so that every spelling is found. */
    simpleName: text("simple_name").notNull(),
    isFull: boolean("is_full").notNull().default(true),
    isMain: boolean("is_main").notNull().default(false),
    website: text("website"),
    address: text("address"),
    contactName: text("contact_name"),
    contactDesignation: text("contact_designation"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
  },
  (table) => [
    unique("full_companies_once").on(table.semesterId, table.simpleName),
    check(
      "full_companies_main_is_complete",
      sql`NOT ${table.isMain} OR (${table.address} IS NOT NULL AND ${table.contactName} IS NOT NULL AND ${table.contactDesignation} IS NOT NULL AND ${table.contactEmail} IS NOT NULL AND ${table.contactPhone} IS NOT NULL)`,
    ),
  ],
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

/** Accounts that entered the correct course code. */
export const courseAccess = pgTable(
  "course_access",
  {
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.semesterId, table.userId] })],
);

/** Companies that a teacher has verified, or that an admin has put together from several spellings. */
export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    website: text("website"),
    address: text("address").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("companies_name").on(sql`lower(${table.name})`)],
);

export const teamStatus = pgEnum("team_status", ["pending", "approved", "rejected"]);

export const teams = pgTable(
  "teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id),
    /** The Google account that manages the team. Empty for a group made by a teacher, until an account is entered. */
    leaderUserId: uuid("leader_user_id").references(() => users.id),
    leaderStudentId: uuid("leader_student_id")
      .notNull()
      .references(() => students.id),
    phone: text("phone").notNull(),
    canTakeMore: boolean("can_take_more").notNull(),
    status: teamStatus("status").notNull().default("pending"),
    /** Given at the first approval. It stays with the team after an undo, so no other team gets it. */
    groupNumber: integer("group_number"),
    decidedAt: time("decided_at"),
    /** Shown to the leader. */
    rejectionReason: text("rejection_reason"),
    /** Empty while the Drive folder still has to be made or renamed. */
    filedAt: time("filed_at"),
    submittedEmail: text("submitted_email").notNull(),
    submittedIp: text("submitted_ip"),
    submittedAt: time("submitted_at").notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("teams_one_per_account").on(table.semesterId, table.leaderUserId),
    unique("teams_group_number").on(table.semesterId, table.groupNumber),
    check("teams_approved_with_number", sql`${table.status} <> 'approved' OR ${table.groupNumber} IS NOT NULL`),
    index("teams_semester").on(table.semesterId, table.createdAt),
  ],
);

/** Everyone named in a registration, with the leader. Teams that wait for approval may overlap. */
export const teamMembers = pgTable(
  "team_members",
  {
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
  },
  (table) => [primaryKey({ columns: [table.teamId, table.studentId] }), index("team_members_student").on(table.studentId)],
);

/** Students in approved teams. The primary key stops two teams from getting the same student. */
export const studentLocks = pgTable(
  "student_locks",
  {
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id),
  },
  (table) => [primaryKey({ columns: [table.semesterId, table.studentId] })],
);

/** Where a team goes. The company details are kept as they were sent. */
export const teamPlacements = pgTable(
  "team_placements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    /** Empty until the company is checked. */
    companyId: uuid("company_id").references(() => companies.id),
    companyName: text("company_name").notNull(),
    website: text("website"),
    address: text("address").notNull(),
    contactName: text("contact_name").notNull(),
    contactDesignation: text("contact_designation").notNull(),
    contactEmail: text("contact_email").notNull(),
    contactPhone: text("contact_phone").notNull(),
    typeOfWork: text("type_of_work").notNull(),
    /** Empty, like the company name, while a group made by a teacher has no company yet. */
    startsOn: date("starts_on"),
    endsOn: date("ends_on"),
    /** A company that declined stays as history. */
    isActive: boolean("is_active").notNull().default(true),
    /** A teacher has checked that the company is real. */
    verifiedAt: time("verified_at"),
    /** The steps with this company. A new company starts from the beginning. */
    emailedAt: time("emailed_at"),
    confirmedAt: time("confirmed_at"),
    declinedAt: time("declined_at"),
    documentsReadyAt: time("documents_ready_at"),
    collectedAt: time("collected_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("team_placements_one_active").on(table.teamId).where(sql`${table.isActive}`),
    check("team_placements_dates_in_order", sql`${table.endsOn} >= ${table.startsOn}`),
    check(
      "team_placements_steps_in_order",
      sql`(coalesce(${table.confirmedAt}, ${table.declinedAt}) IS NULL OR ${table.emailedAt} IS NOT NULL)
        AND (${table.documentsReadyAt} IS NULL OR ${table.confirmedAt} IS NOT NULL)
        AND (${table.collectedAt} IS NULL OR ${table.documentsReadyAt} IS NOT NULL)`,
    ),
  ],
);

/** What a leader wants to change after the approval. Nothing changes until an admin agrees. */
export const changeRequests = pgTable(
  "change_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["members", "company"] }).notNull(),
    status: text("status", { enum: ["open", "approved", "refused"] }).notNull().default("open"),
    details: jsonb("details").notNull(),
    /** Shown to the leader when the request is refused. */
    answer: text("answer"),
    createdAt: createdAt(),
    decidedAt: time("decided_at"),
  },
  (table) => [uniqueIndex("change_requests_one_open").on(table.teamId, table.kind).where(sql`${table.status} = 'open'`)],
);

/** Private notes of the admins. Never send them to a leader. */
export const teamNotes = pgTable(
  "team_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("team_notes_team").on(table.teamId)],
);

/** Never put phone numbers, secrets or file addresses in here. */
export const activityLog = pgTable(
  "activity_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: time("at").notNull().defaultNow(),
    userId: uuid("user_id").references(() => users.id),
    /** The entry stays when the semester or the team is deleted. */
    semesterId: uuid("semester_id").references(() => semesters.id, { onDelete: "set null" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    /** What it was about, such as a student ID or a person's name. */
    detail: text("detail"),
  },
  (table) => [index("activity_log_at").on(table.at), index("activity_log_team").on(table.teamId)],
);

/** The Google account that keeps the files. */
export const googleConnections = pgTable("google_connections", {
  purpose: text("purpose", { enum: ["drive"] }).primaryKey(),
  /** Google's own ID for the account, because an email address can change. */
  accountId: text("account_id").notNull(),
  email: text("email").notNull(),
  encryptedToken: text("encrypted_token").notNull(),
  /** Set when Google refuses the saved permission. The super admin has to connect again. */
  brokenAt: time("broken_at"),
  connectedAt: time("connected_at").notNull().defaultNow(),
}, (table) => [check("google_connections_only_drive", sql`${table.purpose} = 'drive'`)]);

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
    kind: text("kind", { enum: ["test", "id-card", "photo", "marking", "presentation"] }).notNull(),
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
    /** The number of a photo. Always 1 for a file that a team has only once. */
    slot: integer("slot"),
    /** Empty until the form that belongs to the file is sent. */
    teamId: uuid("team_id").references(() => teams.id),
    /** Empty while the browser is still sending the file. */
    checkedAt: time("checked_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("files_semester").on(table.semesterId, table.kind),
    uniqueIndex("files_one_id_card_per_team").on(table.teamId).where(sql`${table.kind} = 'id-card'`),
    // Two uploads at the same moment can't take the same place.
    uniqueIndex("files_one_per_place").on(table.teamId, table.kind, table.slot).where(sql`${table.checkedAt} IS NOT NULL`),
  ],
);

/** Forms that were uploaded before the app took them from the folder "forms". Nothing reads or writes them any more. */
export const formFiles = pgTable(
  "form_files",
  {
    semesterId: uuid("semester_id")
      .notNull()
      .references(() => semesters.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["letter", "marks", "rubrics"] }).notNull(),
    name: text("name").notNull(),
    mimeType: text("mime_type").notNull(),
    data: bytes("data").notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.semesterId, table.kind] })],
);
