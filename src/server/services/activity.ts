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
  | "Archived a semester"
  | "Added an important date"
  | "Removed an important date"
  | "Added a student"
  | "Changed a student"
  | "Removed a student"
  | "Uploaded the student list"
  | "Connected Google Drive"
  | "Registered a team"
  | "Paused registration"
  | "Resumed registration";

type About = { semesterId?: string; detail?: string };

export async function logActivity(db: Database | Transaction, action: Action, userId: string | null, about: About = {}) {
  await db.insert(activityLog).values({ action, userId, ...about });
}
