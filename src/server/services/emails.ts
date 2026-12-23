import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { formatDay } from "@/lib/dates";
import { isReplyLate, progressOf } from "@/lib/progress";
import { type CompanyEmail, EMAIL_TEMPLATES, type EmailKind, fillText } from "@/lib/templates";
import { getDb, type Transaction } from "@/server/db";
import {
  emailClaims, emails, emailTeams, emailTemplates, semesters, semesterTeachers, staff, students, teamMembers, teamPlacements, teams, users,
} from "@/server/db/schema";
import { sendMessage, UnclearError } from "@/server/google/gmail";
import { logActivity } from "./activity";
import { isDuplicate, UserError } from "./errors";
import { isEmailReady } from "./google-connections";
import { requireEditable, type Semester } from "./semesters";
import { getAppIdentity } from "./settings";
import { groupName } from "./teams";

const ALREADY = "This email was already sent, or someone is sending it now. Reload the page.";

// ---------- Texts ----------

export async function getTemplate(semesterId: string, kind: EmailKind) {
  const [row] = await getDb()
    .select({ subject: emailTemplates.subject, body: emailTemplates.body })
    .from(emailTemplates)
    .where(and(eq(emailTemplates.semesterId, semesterId), eq(emailTemplates.kind, kind)));
  const { subject, body } = EMAIL_TEMPLATES[kind];
  return row ?? { subject, body };
}

/** Null puts the neutral text back. */
export async function saveTemplate(semesterId: string, kind: EmailKind, text: { subject: string; body: string } | null, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    if (text) {
      await tx
        .insert(emailTemplates)
        .values({ semesterId, kind, ...text })
        .onConflictDoUpdate({ target: [emailTemplates.semesterId, emailTemplates.kind], set: { ...text, updatedAt: new Date() } });
    } else {
      await tx.delete(emailTemplates).where(and(eq(emailTemplates.semesterId, semesterId), eq(emailTemplates.kind, kind)));
    }
    await logActivity(tx, "Changed an email text", userId, { semesterId, detail: EMAIL_TEMPLATES[kind].title });
  });
}

// ---------- Sending once ----------

type NewEmail = {
  semesterId: string;
  kind: typeof emails.$inferSelect.kind;
  recipients: string[];
  subject: string;
  body: string;
  userId: string | null;
  teams: { teamId: string; placementId: string | null }[];
  /** What the email is for. The database accepts each claim only once. */
  claims: string[];
};

async function claimEmail(tx: Transaction, { teams: about, claims, ...email }: NewEmail, state: "sending" | "by-hand") {
  const [row] = await tx.insert(emails).values({ ...email, state }).returning();
  if (about.length > 0) await tx.insert(emailTeams).values(about.map((team) => ({ emailId: row!.id, ...team })));
  await tx.insert(emailClaims).values(claims.map((claim) => ({ claim, emailId: row!.id })));
  return row!;
}

const alreadyClaimed = (error: unknown): never => {
  if (isDuplicate(error)) throw new UserError(ALREADY);
  throw error;
};

/** Saves the result. An email to a company also moves its teams to the next step. */
async function finishEmail(tx: Transaction, email: typeof emails.$inferSelect, state: "sent" | "by-hand") {
  await tx.update(emails).set({ state, problem: null }).where(eq(emails.id, email.id));
  if (email.kind !== "company" && email.kind !== "reminder") return;
  const about = await tx.select().from(emailTeams).where(eq(emailTeams.emailId, email.id));
  for (const { teamId, placementId } of about) {
    if (placementId) {
      await tx
        .update(teamPlacements)
        .set({ emailedAt: sql`coalesce(${teamPlacements.emailedAt}, ${email.createdAt})`, lastEmailAt: email.createdAt })
        .where(eq(teamPlacements.id, placementId));
    }
    const action = email.kind === "company" ? "Emailed a company" : "Sent a reminder";
    await logActivity(tx, action, email.userId, { semesterId: email.semesterId, teamId, detail: state === "by-hand" ? "Sent by hand" : undefined });
  }
}

/** The claims are given back, so the email can be tried again. */
async function failEmail(tx: Transaction, id: string, problem: string) {
  await tx.update(emails).set({ state: "failed", problem }).where(eq(emails.id, id));
  await tx.delete(emailClaims).where(eq(emailClaims.emailId, id));
}

/** The email is already claimed. If the server stops in the middle, the email stays "sending" and is never repeated. */
async function deliver(email: typeof emails.$inferSelect) {
  const { title } = await getAppIdentity();
  try {
    await sendMessage({ fromName: title, to: email.recipients, subject: email.subject, body: email.body });
  } catch (error) {
    if (error instanceof UserError && !(error instanceof UnclearError)) await getDb().transaction((tx) => failEmail(tx, email.id, error.message));
    else await getDb().update(emails).set({ state: "unclear" }).where(eq(emails.id, email.id));
    throw error;
  }
  await getDb().transaction((tx) => finishEmail(tx, email, "sent"));
}

/** Google did not answer, or the server stopped while it was sending. */
const isUnclear = or(eq(emails.state, "unclear"), and(eq(emails.state, "sending"), lt(emails.createdAt, sql`now() - interval '2 minutes'`)));

/** Newest first. The caller has checked that the viewer may see this team. */
export async function listEmails(teamId: string) {
  return getDb()
    .select({
      id: emails.id,
      kind: emails.kind,
      recipients: emails.recipients,
      subject: emails.subject,
      state: emails.state,
      problem: emails.problem,
      at: emails.createdAt,
      placementId: emailTeams.placementId,
      needsAnswer: sql<boolean>`${emails.kind} IN ('company', 'reminder') AND ${isUnclear}`,
    })
    .from(emailTeams)
    .innerJoin(emails, eq(emails.id, emailTeams.emailId))
    .where(eq(emailTeams.teamId, teamId))
    .orderBy(desc(emails.createdAt));
}

/** A teacher has looked in the Sent folder. */
export async function settleEmail(semesterId: string, id: string, wasSent: boolean) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    const [email] = await tx
      .select()
      .from(emails)
      .where(and(eq(emails.id, id), eq(emails.semesterId, semesterId), inArray(emails.kind, ["company", "reminder"]), isUnclear))
      .for("update");
    if (!email) throw new UserError("This was already answered. Reload the page.");
    if (wasSent) await finishEmail(tx, email, "sent");
    else await failEmail(tx, id, "It was not in the Sent folder.");
  });
}

// ---------- Emails to companies ----------

type CompanyKind = CompanyEmail["kind"];

const placedTeam = {
  id: teams.id,
  status: teams.status,
  groupNumber: teams.groupNumber,
  placement: teamPlacements,
};
type PlacedTeam = { id: string; status: "pending" | "approved" | "rejected"; groupNumber: number | null; placement: typeof teamPlacements.$inferSelect };

/** Which email this team needs now. */
export function emailNeeded({ status, placement }: Pick<PlacedTeam, "status" | "placement">): CompanyKind | null {
  const progress = progressOf(status, placement);
  if (progress === "approved" && placement.verifiedAt) return "company";
  return isReplyLate(progress, placement) ? "reminder" : null;
}

/** Everything for the preview page. Other teams that go to the same company are offered for the same email. */
export async function prepareCompanyEmail(semester: Semester, teamId: string, withIds: string[], userId: string) {
  if (!z.uuid().safeParse(teamId).success) return null;
  const db = getDb();
  const activeTeams = () => db.select(placedTeam).from(teams).innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive));
  const [team] = await activeTeams().where(and(eq(teams.id, teamId), eq(teams.semesterId, semester.id)));
  if (!team) return null;
  const kind = emailNeeded(team);
  const { companyId } = team.placement;
  if (!kind || !companyId) return { team, kind: null };

  const same = await activeTeams()
    .where(
      and(eq(teams.semesterId, semester.id), eq(teams.status, "approved"), eq(teamPlacements.companyId, companyId), sql`${teams.id} <> ${teamId}`),
    )
    .orderBy(teams.groupNumber);
  const others = same.filter((other) => emailNeeded(other) === kind);
  const chosen = [team, ...others.filter(({ id }) => withIds.includes(id))];

  const [members, template, app, [sender]] = await Promise.all([
    db
      .select({ teamId: teamMembers.teamId, studentId: students.studentId, name: students.name })
      .from(teamMembers)
      .innerJoin(students, eq(students.id, teamMembers.studentId))
      .where(inArray(teamMembers.teamId, chosen.map(({ id }) => id)))
      .orderBy(students.studentId),
    getTemplate(semester.id, kind),
    getAppIdentity(),
    db
      .select({ name: sql<string>`coalesce(${staff.displayName}, ${users.name})`, title: staff.designation })
      .from(users)
      .innerJoin(staff, eq(staff.userId, users.id))
      .where(eq(users.id, userId)),
  ]);
  const dates = ({ placement }: PlacedTeam) => `${formatDay(placement.startsOn)} to ${formatDay(placement.endsOn)}`;
  const names = (id: string) =>
    members.filter((member) => member.teamId === id).map((member, index) => `${index + 1}. ${member.name} (ID ${member.studentId})`);
  const { placement } = team;
  const values = {
    group: chosen.map(({ groupNumber }) => groupName(groupNumber!)).join(", "),
    company: placement.companyName,
    contact: placement.contactName,
    designation: placement.contactDesignation,
    students: chosen
      .map((one) => [...(chosen.length > 1 ? [`${groupName(one.groupNumber!)}, ${dates(one)}:`] : []), ...names(one.id)].join("\n"))
      .join("\n\n"),
    dates: [...new Set(chosen.map(dates))].join("; "),
    start: formatDay(placement.startsOn),
    end: formatDay(placement.endsOn),
    teacher: sender?.name,
    teacher_title: sender?.title ?? undefined,
    department: app.department ?? app.title,
    app: app.title,
    semester: semester.name,
  };
  return {
    team,
    kind,
    chosenIds: chosen.map(({ id }) => id),
    others: others.map((other) => ({ id: other.id, name: groupName(other.groupNumber!), email: other.placement.contactEmail })),
    to: placement.contactEmail,
    subject: fillText(template.subject, values),
    body: fillText(template.body, values),
  };
}

/** Checks everything again and claims the email for all chosen teams, or for none. */
async function claimCompanyEmail(tx: Transaction, semesterId: string, email: CompanyEmail, state: "sending" | "by-hand", userId: string) {
  await requireEditable(tx, semesterId);
  const ids = [...new Set(email.teamIds)];
  await tx.select({ id: teams.id }).from(teams).where(inArray(teams.id, ids)).orderBy(teams.id).for("update");
  const rows = await tx
    .select(placedTeam)
    .from(teams)
    .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
    .where(and(inArray(teams.id, ids), eq(teams.semesterId, semesterId)));
  if (rows.length !== ids.length) throw new UserError("A chosen team does not exist in this semester.");
  if (rows.some(({ status, placement }) => status === "approved" && !placement.verifiedAt)) {
    throw new UserError("First tick that the company is verified.");
  }
  if (rows.some((row) => emailNeeded(row) !== email.kind)) throw new UserError(ALREADY);
  if (new Set(rows.map(({ placement }) => placement.companyId)).size > 1) throw new UserError("One email can introduce only teams with the same company.");
  return claimEmail(
    tx,
    {
      semesterId,
      kind: email.kind,
      recipients: [email.to],
      subject: email.subject,
      body: email.body,
      userId,
      teams: rows.map(({ id, placement }) => ({ teamId: id, placementId: placement.id })),
      claims: rows.map(({ placement }) =>
        email.kind === "company" ? `company:${placement.id}` : `reminder:${placement.id}:${placement.lastEmailAt!.toISOString()}`,
      ),
    },
    state,
  );
}

export async function sendCompanyEmail(semesterId: string, email: CompanyEmail, userId: string) {
  const row = await getDb()
    .transaction((tx) => claimCompanyEmail(tx, semesterId, email, "sending", userId))
    .catch(alreadyClaimed);
  await deliver(row);
}

/** For a teacher who sent the text from another place, for example because Gmail did not work. */
export async function markAsSent(semesterId: string, email: CompanyEmail, userId: string) {
  await getDb()
    .transaction(async (tx) => finishEmail(tx, await claimCompanyEmail(tx, semesterId, email, "by-hand", userId), "by-hand"))
    .catch(alreadyClaimed);
}

// ---------- Emails that are sent by themselves ----------

type LeaderKind = "approved" | "rejected" | "documents";

/** Sends one email, but never twice for the same reason. A problem is saved and shown, and it never stops the decision. */
async function sendByItself(email: NewEmail) {
  try {
    const [known] = await getDb().select().from(emailClaims).where(inArray(emailClaims.claim, email.claims));
    if (known) return;
    await deliver(await getDb().transaction((tx) => claimEmail(tx, email, "sending")));
  } catch (error) {
    if (error instanceof UserError || isDuplicate(error)) return;
    console.error("An automatic email was not sent:", error instanceof Error ? error.name : "unknown error");
  }
}

/** Call it after the decision is saved. */
export async function notifyLeaders(kind: LeaderKind, semesterId: string, teamIds: string[], origin: string) {
  if (teamIds.length === 0 || !(await isEmailReady())) return;
  const app = await getAppIdentity();
  const rows = await getDb()
    .select({ team: teams, placement: teamPlacements, email: users.email, leader: students.name, semester: semesters })
    .from(teams)
    .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
    .innerJoin(users, eq(users.id, teams.leaderUserId))
    .innerJoin(students, eq(students.id, teams.leaderStudentId))
    .innerJoin(semesters, eq(semesters.id, teams.semesterId))
    .where(
      and(
        inArray(teams.id, teamIds),
        eq(teams.semesterId, semesterId),
        eq(teams.status, kind === "rejected" ? "rejected" : "approved"),
        kind === "documents" ? isNotNull(teamPlacements.documentsReadyAt) : undefined,
      ),
    );
  const notify = async ({ team, placement, email, leader, semester }: (typeof rows)[number]) => {
    const template = await getTemplate(semester.id, kind);
    const values = {
      leader,
      group: team.groupNumber === null ? "" : groupName(team.groupNumber),
      company: placement.companyName,
      reason: team.rejectionReason ?? "",
      link: `${origin}/continue`,
      department: app.department ?? "",
      app: app.title,
      semester: semester.name,
    };
    const decision = kind === "documents" ? placement.documentsReadyAt! : team.decidedAt!;
    await sendByItself({
      semesterId: semester.id,
      kind,
      recipients: [email],
      subject: fillText(template.subject, values),
      body: fillText(template.body, values),
      userId: null,
      teams: [{ teamId: team.id, placementId: placement.id }],
      claims: [`${kind}:${team.id}:${decision.toISOString()}`],
    });
  };
  for (let i = 0; i < rows.length; i += 5) await Promise.all(rows.slice(i, i + 5).map(notify));
}

/** Tells the super admins and the teachers of the semester that registration was paused. */
export async function alertPaused(origin: string) {
  const paused = await getDb()
    .select()
    .from(semesters)
    .where(and(isNotNull(semesters.registrationPausedAt), isNull(semesters.archivedAt)));
  if (paused.length === 0 || !(await isEmailReady())) return;
  const { title } = await getAppIdentity();
  for (const semester of paused) {
    const admins = await getDb()
      .select({ email: users.email })
      .from(staff)
      .innerJoin(users, eq(users.id, staff.userId))
      .where(
        or(
          staff.isSuperAdmin,
          sql`EXISTS (SELECT 1 FROM ${semesterTeachers} WHERE ${semesterTeachers.userId} = ${staff.userId} AND ${semesterTeachers.semesterId} = ${semester.id})`,
        ),
      );
    await sendByItself({
      semesterId: semester.id,
      kind: "paused",
      recipients: admins.map(({ email }) => email),
      subject: `Registration is paused: ${semester.name}`,
      body: `More than ${semester.registrationsPerHour} teams registered within an hour in ${semester.name}, so registration is paused.\n\nPlease check that the teams are real. Then a super admin can resume registration in the semester settings:\n${origin}/admin/s/${semester.id}/teams\n\n${title}`,
      userId: null,
      teams: [],
      claims: [`paused:${semester.id}:${semester.registrationPausedAt!.toISOString()}`],
    });
  }
}

/** Sends a short email to the super admin who presses the button. */
export async function sendTestEmail(to: string) {
  const { title } = await getAppIdentity();
  await sendMessage({ fromName: title, to: [to], subject: `Test email from ${title}`, body: `This is a test. The email account of ${title} works.` });
}
