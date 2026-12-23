import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => time("created_at").notNull().defaultNow();
const updatedAt = () =>
  time("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** One row only. It is created by the running app, never by a migration. */
export const appSettings = pgTable(
  "app_settings",
  {
    id: boolean("id").primaryKey().default(true),
    appTitle: text("app_title"),
    departmentName: text("department_name"),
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
  createdAt: createdAt(),
});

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
    action: text("action").notNull(),
  },
  (table) => [index("activity_log_at").on(table.at)],
);
