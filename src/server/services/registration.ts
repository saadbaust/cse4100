import "server-only";
import { and, asc, count, desc, eq, gt, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { sameCode } from "@/lib/course-code";
import { FILE_TYPES } from "@/lib/files";
import type { Placement, Registration } from "@/lib/registration";
import { getDb, type Transaction } from "@/server/db";
import { companies, courseAccess, files, semesters, studentLocks, students, teamMembers, teamPlacements, teams } from "@/server/db/schema";
import type { Viewer } from "./accounts";
import { logActivity } from "./activity";
import { ensureSemesterFolders } from "./drive-folders";
import { isDuplicate, UserError } from "./errors";
import { discardUnusedFiles, startUpload, uploadSchema } from "./files";
import { isDriveReady } from "./google-connections";
import { clearAttempts, takeAttempt } from "./rate-limits";
import { registrationState, requireEditable, type Semester } from "./semesters";
import { pattern } from "./students";

const CLOSED = "Registration has just closed, so this was not sent. Please talk to your course teacher.";
const REGISTERED = "You have already registered a team in this semester.";
const PAUSED = "Too many teams are registering at the moment, so registration is paused. Your course teacher can see this. Please keep this page open and try again later.";

async function listActiveSemesters() {
  const [driveReady, rows] = await Promise.all([
    isDriveReady(),
    getDb().select().from(semesters).where(isNull(semesters.archivedAt)).orderBy(desc(semesters.createdAt)),
  ]);
  return rows.map((semester) => ({ semester, state: registrationState(semester, driveReady) }));
}

/** Five wrong codes in a row block the account for 30 minutes. */
export async function enterCourseCode(typed: string, userId: string) {
  const key = `course-code:${userId}`;
  if (!(await takeAttempt(key, { limit: 5, minutes: 30, fromLast: true }))) {
    throw new UserError("Too many wrong codes. Please wait 30 minutes and try again.");
  }
  const match = (await listActiveSemesters()).find(({ semester, state }) => state.open && sameCode(semester.courseCode, typed));
  if (!match) throw new UserError("This code is not correct. Ask your course teacher for the code.");
  await getDb().insert(courseAccess).values({ semesterId: match.semester.id, userId }).onConflictDoNothing();
  await clearAttempts(key);
}

/** The semester whose code this account has entered. An open one comes first. */
async function findAccess(userId: string) {
  const [active, access] = await Promise.all([
    listActiveSemesters(),
    getDb().select({ id: courseAccess.semesterId }).from(courseAccess).where(eq(courseAccess.userId, userId)),
  ]);
  const mine = active.filter(({ semester }) => access.some(({ id }) => id === semester.id));
  return mine.find(({ state }) => state.open) ?? mine[0] ?? null;
}

/** The team this account leads. A locked semester does not count any more. */
export async function findOwnTeam(userId: string) {
  const [row] = await getDb()
    .select({ team: teams, placement: teamPlacements, semester: semesters })
    .from(teams)
    .innerJoin(semesters, eq(semesters.id, teams.semesterId))
    .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
    .where(and(eq(teams.leaderUserId, userId), isNull(semesters.archivedAt)))
    .orderBy(desc(semesters.createdAt))
    .limit(1);
  return row ?? null;
}

/** Leaders keep their access after registration has closed, to correct a rejected form or to ask for a change. */
async function requireAccess(userId: string) {
  const own = await findOwnTeam(userId);
  if (own) return own.semester;
  const access = await findAccess(userId);
  if (!access) throw new UserError("The course code has changed. Reload this page and enter the new code.");
  if (!access.state.open) throw new UserError(access.semester.registrationPausedAt ? PAUSED : CLOSED);
  return access.semester;
}

export async function listMembers(teamId: string) {
  return getDb()
    .select({ id: students.id, studentId: students.studentId, name: students.name })
    .from(teamMembers)
    .innerJoin(students, eq(students.id, teamMembers.studentId))
    .where(eq(teamMembers.teamId, teamId))
    .orderBy(asc(students.studentId));
}

export async function listCompanies() {
  return getDb()
    .select({ id: companies.id, name: companies.name, website: companies.website, address: companies.address })
    .from(companies)
    .orderBy(asc(companies.name));
}

/** What the leader sees on the registration page. It holds only the leader's own team. */
export async function getRegistration(userId: string) {
  const own = await findOwnTeam(userId);
  if (own) {
    const { team, placement } = own;
    const members = await listMembers(team.id);
    if (team.status !== "rejected") return { step: team.status, team, placement, members };
    return { step: "form" as const, companies: await listCompanies(), previous: { team, placement, members } };
  }
  const [access, active] = await Promise.all([findAccess(userId), listActiveSemesters()]);
  if (access?.state.open) {
    return { step: "form" as const, companies: await listCompanies(), previous: null };
  }
  if (active.some(({ state }) => state.open)) return { step: "code" as const };
  return { step: "closed" as const, label: (access ?? active[0])?.state.label ?? "Registration is closed" };
}

/** For the admins, who may see the whole list of the semester. */
export async function searchSemester(semesterId: string, typed: string) {
  const text = typed.trim().slice(0, 100);
  return [...text].length < 3 ? [] : findStudents(semesterId, text);
}

/** Shows only ID and name, and only to accounts that know the course code. */
export async function searchStudents(typed: string, userId: string) {
  const text = typed.trim().slice(0, 100);
  if ([...text].length < 3) return [];
  const semester = await requireAccess(userId);
  if (!(await takeAttempt(`student-search:${userId}`, { limit: 120, minutes: 10 }))) {
    throw new UserError("Too many searches. Please wait 10 minutes and try again.");
  }
  return findStudents(semester.id, text);
}

function findStudents(semesterId: string, text: string) {
  return getDb()
    .select({
      id: students.id,
      studentId: students.studentId,
      name: students.name,
      assigned: sql<boolean>`${studentLocks.teamId} IS NOT NULL`,
    })
    .from(students)
    .leftJoin(studentLocks, eq(studentLocks.studentId, students.id))
    .where(
      and(
        eq(students.semesterId, semesterId),
        or(ilike(students.studentId, pattern(text)), ilike(students.name, pattern(text))),
      ),
    )
    .orderBy(asc(students.studentId))
    .limit(10);
}

const ID_CARD = "The photo of the ID card must be a JPG or PNG picture.";

export async function startIdCardUpload(input: unknown, viewer: Viewer, origin: string) {
  const upload = uploadSchema.refine(({ type }) => type !== "application/pdf", ID_CARD).safeParse(input);
  if (!upload.success) {
    const [issue] = upload.error.issues;
    throw new UserError(issue?.path[0] === "type" ? ID_CARD : (issue?.message ?? ID_CARD));
  }
  const semester = await requireAccess(viewer.userId);
  const own = await findOwnTeam(viewer.userId);
  if (own && own.team.status !== "rejected") throw new UserError(REGISTERED);
  const { pending } = await ensureSemesterFolders(semester);
  await discardUnusedFiles("id-card", semester.id, viewer.userId);
  const name = `ID card - ${viewer.name}.${FILE_TYPES[upload.data.type].toLowerCase()}`;
  return startUpload(
    { ...upload.data, name },
    { kind: "id-card", semesterId: semester.id, folderId: pending, userId: viewer.userId, origin },
  );
}

/** Reads who is chosen and refuses students who are already in an approved team. */
export async function checkMembers(tx: Transaction, semesterId: string, ids: string[]) {
  const rows = await tx
    .select({ studentId: students.studentId, name: students.name, assigned: sql<boolean>`${studentLocks.teamId} IS NOT NULL` })
    .from(students)
    .leftJoin(studentLocks, eq(studentLocks.studentId, students.id))
    .where(and(eq(students.semesterId, semesterId), inArray(students.id, ids)));
  if (rows.length !== ids.length) throw new UserError("A chosen student is not in the list any more. Please choose the students again.");
  const taken = rows.filter((row) => row.assigned).map((row) => `${row.studentId} ${row.name}`);
  if (taken.length > 0) throw new UserError(`Already in an approved team: ${taken.join(", ")}. If this is wrong, talk to your course teacher.`);
}

async function readCompany(tx: Transaction, company: Placement["company"]) {
  if (company.kind === "new") {
    return { companyId: null, companyName: company.name, website: company.website, address: company.address };
  }
  const [saved] = await tx.select().from(companies).where(eq(companies.id, company.id));
  if (!saved) throw new UserError("This company is not in the list any more. Please add it as a new company.");
  return { companyId: saved.id, companyName: saved.name, website: saved.website, address: saved.address };
}

/** The company details as they are saved with a team. */
export async function readPlacement(tx: Transaction, { company, ...rest }: Placement) {
  const { contactName, contactDesignation, contactEmail, contactPhone, typeOfWork, startsOn, endsOn } = rest;
  return { ...(await readCompany(tx, company)), contactName, contactDesignation, contactEmail, contactPhone, typeOfWork, startsOn, endsOn };
}

/**
 * Pauses registration when more teams arrive in an hour than allowed. The semester
 * row is locked, so registrations that arrive together are counted one by one.
 */
async function pauseIfTooMany(tx: Transaction, semester: Semester) {
  const [row] = await tx
    .select({ total: count() })
    .from(teams)
    .where(
      and(
        eq(teams.semesterId, semester.id),
        gt(teams.createdAt, sql`now() - interval '1 hour'`),
        semester.registrationResumedAt ? gt(teams.createdAt, semester.registrationResumedAt) : undefined,
      ),
    );
  if (row!.total < semester.registrationsPerHour) return false;
  await tx.update(semesters).set({ registrationPausedAt: new Date() }).where(eq(semesters.id, semester.id));
  await logActivity(tx, "Paused registration", null, { semesterId: semester.id });
  return true;
}

/** Saves the registration completely or not at all. A rejected one is replaced by the corrected one. */
export async function registerTeam(values: Registration, viewer: Viewer, ip: string) {
  const { userId } = viewer;
  if (!(await takeAttempt(`register:${userId}`, { limit: 20, minutes: 60 }))) {
    throw new UserError("Too many tries. Please wait an hour and try again.");
  }
  const { id: semesterId } = await requireAccess(userId);
  const driveReady = await isDriveReady();
  const ids = [values.leaderId, ...values.memberIds];

  const paused = await getDb()
    .transaction(async (tx) => {
      const semester = await requireEditable(tx, semesterId, "update");
      const [before] = await tx
        .select()
        .from(teams)
        .where(and(eq(teams.semesterId, semesterId), eq(teams.leaderUserId, userId)));
      if (before && before.status !== "rejected") throw new UserError(REGISTERED);
      if (!before && semester.registrationPausedAt) return true;
      if (!before && !registrationState(semester, driveReady).open) throw new UserError(CLOSED);
      await checkMembers(tx, semesterId, ids);
      const placement = await readPlacement(tx, values);
      if (!before && (await pauseIfTooMany(tx, semester))) return true;

      const details = {
        leaderStudentId: values.leaderId,
        phone: values.phone,
        canTakeMore: values.canTakeMore,
        status: "pending" as const,
        rejectionReason: null,
        decidedAt: null,
        submittedEmail: viewer.email,
        submittedIp: ip,
        submittedAt: new Date(),
      };
      let teamId: string;
      if (before) {
        teamId = before.id;
        await tx.update(teams).set(details).where(eq(teams.id, teamId));
        await tx.delete(teamMembers).where(eq(teamMembers.teamId, teamId));
        await tx.delete(teamPlacements).where(and(eq(teamPlacements.teamId, teamId), teamPlacements.isActive));
      } else {
        const [team] = await tx.insert(teams).values({ ...details, semesterId, leaderUserId: userId }).returning({ id: teams.id });
        teamId = team!.id;
      }
      await tx.insert(teamMembers).values(ids.map((studentId) => ({ teamId, studentId })));
      await tx.insert(teamPlacements).values({ teamId, ...placement });

      const photo = await tx
        .update(files)
        .set({ teamId })
        .where(
          and(
            eq(files.id, values.idCardId),
            eq(files.kind, "id-card"),
            eq(files.semesterId, semesterId),
            eq(files.uploadedBy, userId),
            isNull(files.teamId),
            isNotNull(files.checkedAt),
          ),
        )
        .returning({ id: files.id });
      if (photo.length === 0) throw new UserError("The photo of the ID card is missing. Please choose the photo again.");
      const [leader] = await tx.select({ studentId: students.studentId }).from(students).where(eq(students.id, values.leaderId));
      const about = { semesterId, teamId, detail: leader!.studentId };
      await logActivity(tx, before ? "Corrected a registration" : "Registered a team", userId, about);
      return false;
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError(REGISTERED);
      throw error;
    });
  if (paused) throw new UserError(PAUSED);
}
