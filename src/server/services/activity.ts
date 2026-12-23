import "server-only";
import type { Database, Transaction } from "@/server/db";
import { activityLog } from "@/server/db/schema";

type Action =
  | "Saved the Google login values"
  | "Became super admin"
  | "Created a recovery code"
  | "Finished setup"
  | "Used the recovery code";

export async function logActivity(db: Database | Transaction, action: Action, userId: string | null) {
  await db.insert(activityLog).values({ action, userId });
}
