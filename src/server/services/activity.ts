import "server-only";
import type { Database, Transaction } from "@/server/db";
import { activityLog } from "@/server/db/schema";

type Action =
  | "Saved the Google login values"
  | "Became super admin"
  | "Created a recovery code"
  | "Finished setup"
  | "Used the recovery code"
  | "Changed the app details"
  | "Changed the logo"
  | "Changed the banner"
  | "Added a person"
  | "Changed a person"
  | "Removed a person"
  | "Created a semester"
  | "Changed the semester settings"
  | "Locked a semester"
  | "Unlocked a semester"
  | "Deleted a semester"
  | "Made a backup"
  | "Added an important date"
  | "Removed an important date"
  | "Added a student"
  | "Changed a student"
  | "Removed a student"
  | "Uploaded the student list"
  | "Connected Google Drive"
  | "Registered a team"
  | "Paused registration"
  | "Resumed registration"
  | "Corrected a registration"
  | "Approved a team"
  | "Approved a rejected team"
  | "Rejected a team"
  | "Undid an approval"
  | "Verified a company"
  | "Created a group"
  | "Changed a team"
  | "Deleted a team"
  | "Changed the team leader"
  | "Blocked a Google account"
  | "Unblocked a Google account"
  | "Asked for a change"
  | "Approved a change"
  | "Refused a change"
  | "Changed a printed form"
  | "Changed the email to companies"
  | "Uploaded a file"
  | "Removed a file"
  | "Merged companies"
  | "Emailed a company"
  | "Company confirmed"
  | "Company declined"
  | "Documents ready"
  | "Documents collected"
  | "Took back a step";

type About = { semesterId?: string; teamId?: string; detail?: string };

export async function logActivity(db: Database | Transaction, action: Action, userId: string | null, about: About = {}) {
  await db.insert(activityLog).values({ action, userId, ...about });
}
