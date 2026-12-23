import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { PHONE } from "@/lib/contact";
import { getDb, type Transaction } from "@/server/db";
import { semesters, semesterTeachers, staff, users } from "@/server/db/schema";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { lockSettings } from "./setup";

const name = z.string().trim().min(2, "Enter the name.").max(120, "The name is too long.");

export const personSchema = z.object({
  name,
  isSuperAdmin: z.boolean(),
  semesterIds: z.array(z.uuid()).max(200),
});
export const newPersonSchema = personSchema.extend({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a complete email address.").max(254)),
});
export const contactSchema = z
  .object({
    name,
    designation: z.string().trim().max(120, "The designation is too long."),
    phone: z
      .string()
      .trim()
      .refine((text) => !text || PHONE.test(text), "Enter the phone number with digits only, such as +880 1XXX XXXXXX."),
    showPhone: z.boolean(),
  })
  .refine(({ phone, showPhone }) => phone || !showPhone, "Enter a phone number, or turn off “Show my phone number”.");

const shownName = sql<string>`coalesce(${staff.displayName}, ${users.name})`;

export async function listPeople() {
  const [people, assigned] = await Promise.all([
    getDb()
      .select({
        userId: staff.userId,
        name: shownName,
        email: users.email,
        isSuperAdmin: staff.isSuperAdmin,
        lastSignInAt: users.lastSignInAt,
      })
      .from(staff)
      .innerJoin(users, eq(users.id, staff.userId))
      .orderBy(asc(staff.createdAt)),
    getDb()
      .select({ userId: semesterTeachers.userId, id: semesters.id, name: semesters.name })
      .from(semesterTeachers)
      .innerJoin(semesters, eq(semesters.id, semesterTeachers.semesterId)),
  ]);
  return people.map((person) => ({ ...person, semesters: assigned.filter((row) => row.userId === person.userId) }));
}

export async function findPerson(userId: string) {
  return (await listPeople()).find((person) => person.userId === userId) ?? null;
}

async function assign(tx: Transaction, userId: string, semesterIds: string[]) {
  await tx.delete(semesterTeachers).where(eq(semesterTeachers.userId, userId));
  if (semesterIds.length === 0) return;
  const known = await tx.select({ id: semesters.id }).from(semesters).where(inArray(semesters.id, semesterIds));
  if (known.length > 0) {
    await tx.insert(semesterTeachers).values(known.map(({ id }) => ({ userId, semesterId: id })));
  }
}

/** Call only after lockSettings, so that two people can't remove each other at the same moment. */
async function requireAnotherSuperAdmin(tx: Transaction, userId: string) {
  const others = await tx
    .select({ id: staff.userId })
    .from(staff)
    .where(and(eq(staff.isSuperAdmin, true), sql`${staff.userId} <> ${userId}`))
    .limit(1);
  if (others.length === 0) throw new UserError("This is the last super admin. Add another super admin first.");
}

export async function addPerson(values: z.output<typeof newPersonSchema>, actorId: string) {
  await getDb().transaction(async (tx) => {
    await tx.insert(users).values({ email: values.email, name: values.name }).onConflictDoNothing();
    const [user] = await tx.select().from(users).where(eq(users.email, values.email));
    if (user!.blockedAt) throw new UserError("This Google account is blocked. Unblock it first.");
    const added = await tx
      .insert(staff)
      .values({ userId: user!.id, isSuperAdmin: values.isSuperAdmin, displayName: values.name })
      .onConflictDoNothing()
      .returning();
    if (added.length === 0) throw new UserError("This person is already in the list.");
    await assign(tx, user!.id, values.semesterIds);
    await logActivity(tx, "Added a person", actorId, { detail: values.name });
  });
}

export async function updatePerson(userId: string, values: z.output<typeof personSchema>, actorId: string) {
  await getDb().transaction(async (tx) => {
    await lockSettings(tx);
    if (!values.isSuperAdmin) await requireAnotherSuperAdmin(tx, userId);
    const changed = await tx
      .update(staff)
      .set({ isSuperAdmin: values.isSuperAdmin, displayName: values.name })
      .where(eq(staff.userId, userId))
      .returning();
    if (changed.length === 0) throw new UserError("This person was already removed.");
    await assign(tx, userId, values.semesterIds);
    await logActivity(tx, "Changed a person", actorId, { detail: values.name });
  });
}

/** Works at once, because every request reads the person's rights again. */
export async function removePerson(userId: string, actorId: string) {
  await getDb().transaction(async (tx) => {
    await lockSettings(tx);
    await requireAnotherSuperAdmin(tx, userId);
    const [removed] = await tx.delete(staff).where(eq(staff.userId, userId)).returning();
    if (removed) await logActivity(tx, "Removed a person", actorId, { detail: removed.displayName ?? undefined });
  });
}

export async function getOwnContact(userId: string) {
  const [row] = await getDb()
    .select({ name: shownName, designation: staff.designation, phone: staff.phone, showPhone: staff.showPhone })
    .from(staff)
    .innerJoin(users, eq(users.id, staff.userId))
    .where(eq(staff.userId, userId));
  return row!;
}

export async function updateOwnContact(userId: string, values: z.output<typeof contactSchema>) {
  await getDb()
    .update(staff)
    .set({
      displayName: values.name,
      designation: values.designation || null,
      phone: values.phone || null,
      showPhone: values.showPhone,
    })
    .where(eq(staff.userId, userId));
}
