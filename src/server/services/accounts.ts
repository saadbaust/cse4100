import "server-only";
import { eq } from "drizzle-orm";
import { getDb, type Transaction } from "@/server/db";
import { staff, users } from "@/server/db/schema";
import { logActivity } from "./activity";
import { hasSuperAdmin, lockSettings, setupTokenMatches } from "./setup";

export type GooglePerson = { googleId: string; email: string; name: string };
export type SignInProblem = "blocked" | "different-account" | "setup-unfinished";
type SignInResult = { ok: true; userId: string } | { ok: false; reason: SignInProblem };

/** Saves the person after Google has confirmed who they are. */
export async function recordSignIn(person: GooglePerson, setupToken: string | undefined): Promise<SignInResult> {
  return getDb().transaction(async (tx): Promise<SignInResult> => {
    if (await hasSuperAdmin(tx)) return saveUser(tx, person);

    // Nobody is in charge yet: only the browser that did the setup may sign in.
    const settings = await lockSettings(tx);
    const claimed = await hasSuperAdmin(tx);
    if (!claimed && (settings.setupCompletedAt || !setupTokenMatches(settings, setupToken))) {
      return { ok: false, reason: "setup-unfinished" };
    }
    const result = await saveUser(tx, person);
    if (result.ok && !claimed) {
      await tx.insert(staff).values({ userId: result.userId, isSuperAdmin: true });
      await logActivity(tx, "Became super admin", result.userId);
    }
    return result;
  });
}

async function saveUser(tx: Transaction, person: GooglePerson): Promise<SignInResult> {
  const email = person.email.toLowerCase();
  const details = { googleId: person.googleId, email, name: person.name, lastSignInAt: new Date() };

  const [byGoogle] = await tx.select().from(users).where(eq(users.googleId, person.googleId));
  const [byEmail] = await tx.select().from(users).where(eq(users.email, email));
  const known = byGoogle ?? byEmail;
  if (known?.blockedAt || byEmail?.blockedAt) return { ok: false, reason: "blocked" };
  // The email belongs to a saved person with another Google account. It may have
  // been given to someone new, so it must not open the old person's access.
  if (byEmail && byEmail.googleId !== null && byEmail.googleId !== person.googleId) {
    return { ok: false, reason: "different-account" };
  }
  if (byGoogle && byEmail && byGoogle.id !== byEmail.id) return { ok: false, reason: "different-account" };

  if (known) {
    await tx.update(users).set(details).where(eq(users.id, known.id));
    return { ok: true, userId: known.id };
  }
  const [created] = await tx
    .insert(users)
    .values(details)
    .onConflictDoUpdate({ target: users.googleId, set: { lastSignInAt: details.lastSignInAt } })
    .returning({ id: users.id });
  return { ok: true, userId: created!.id };
}

export async function findUserIdByGoogleId(googleId: string): Promise<string | undefined> {
  const [row] = await getDb().select({ id: users.id }).from(users).where(eq(users.googleId, googleId));
  return row?.id;
}

export type Viewer = { userId: string; email: string; name: string; isStaff: boolean; isAdmin: boolean; isSuperAdmin: boolean; /** Only for super admins: the role they look at the app with. */ view?: "super-admin" | "admin" | "teacher" };

export async function findViewer(userId: string): Promise<Viewer | null> {
  const [row] = await getDb()
    .select({
      email: users.email,
      name: users.name,
      blockedAt: users.blockedAt,
      staffId: staff.userId,
      isSuperAdmin: staff.isSuperAdmin,
      isAdmin: staff.isAdmin,
    })
    .from(users)
    .leftJoin(staff, eq(staff.userId, users.id))
    .where(eq(users.id, userId));
  if (!row || row.blockedAt) return null;
  return {
    userId,
    email: row.email,
    name: row.name,
    isStaff: row.staffId !== null,
    isAdmin: row.isSuperAdmin === true || row.isAdmin === true,
    isSuperAdmin: row.isSuperAdmin === true,
  };
}
