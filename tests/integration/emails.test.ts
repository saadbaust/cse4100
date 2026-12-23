import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { placementSchema } from "@/lib/registration";
import { companyEmailSchema } from "@/lib/templates";
import { getDb } from "@/server/db";
import { emails, googleConnections, semesters, semesterTeachers, staff, teamPlacements } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { approveRequest, askForCompany, listRequests } from "@/server/services/change-requests";
import {
  alertPaused, getTemplate, listEmails, markAsSent, notifyLeaders, prepareCompanyEmail, saveTemplate, sendCompanyEmail, sendTestEmail, settleEmail,
} from "@/server/services/emails";
import { fillTeamForm, listFormFiles, readFormFile, saveFormFile, savePadMargin } from "@/server/services/forms";
import { saveConnection } from "@/server/services/google-connections";
import { findOwnTeam, registerTeam } from "@/server/services/registration";
import { archiveSemester, createSemester, semesterSchema } from "@/server/services/semesters";
import { setStep } from "@/server/services/steps";
import { approveTeam, listTeams, rejectTeams, undoApproval } from "@/server/services/teams";
import { useTestDatabase } from "../support/database";
import { makeWord, readWord, readXml } from "../support/docx";
import { mail, readMail } from "../support/fake-gmail";
import "../support/fake-google";
import { form, leader, person, prepareSemester, quickPhoto, semester } from "../support/registration";

const ORIGIN = "https://app.example.test";
let database: Awaited<ReturnType<typeof useTestDatabase>>;
let admin: Viewer;
beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await getDb().execute(sql`TRUNCATE emails, email_templates, form_files CASCADE`);
  await prepareSemester();
  admin = await person("owner", "super");
  Object.assign(mail, { sent: [], revoked: false, next: null });
  await saveConnection("email", "email-code", ORIGIN, admin.userId);
});

/** An approved team with a verified company. */
async function approved(name: string, own: number, members: number[] = [], change: object = {}, verified = true) {
  const viewer = await leader(name);
  await registerTeam(form(await quickPhoto(viewer), own, members, change), viewer, "x");
  const { team } = (await findOwnTeam(viewer.userId))!;
  const values = { idCard: "on", noObjection: "on", companyVerified: verified ? "on" : undefined, submittedAt: team.submittedAt.toISOString() } as const;
  await approveTeam(semester.id, team.id, values, admin);
  return { id: team.id, viewer };
}
const placement = async (teamId: string) =>
  (await getDb().select().from(teamPlacements).where(sql`${teamPlacements.teamId} = ${teamId} AND ${teamPlacements.isActive}`))[0]!;
async function prepare(teamId: string, withIds: string[] = []) {
  const email = (await prepareCompanyEmail(semester, teamId, withIds, admin.userId))!;
  if (!email.kind) throw new Error("No email is needed");
  return companyEmailSchema.parse({ ...email, teamIds: email.chosenIds });
}
const send = async (teamId: string, withIds?: string[]) => sendCompanyEmail(semester.id, await prepare(teamId, withIds), admin.userId);
const step = (teamId: string, name: Parameters<typeof setStep>[2], done = true) => setStep(semester.id, teamId, name, done, admin.userId);
const later = (days: number) =>
  getDb().execute(sql`UPDATE team_placements SET emailed_at = emailed_at - make_interval(days => ${days}), last_email_at = last_email_at - make_interval(days => ${days})`);

describe("the email account", () => {
  it("is separate from Drive, encrypted, and can be tested", async () => {
    const rows = await getDb().select().from(googleConnections);
    expect(rows.map(({ purpose, email }) => [purpose, email]).sort()).toEqual([["drive", "drive@example.test"], ["email", "mail@example.test"]]);
    expect(JSON.stringify(rows)).not.toContain("email-refresh");
    await sendTestEmail(admin.email);
    expect(readMail(mail.sent[0]!)).toMatchObject({ to: admin.email, from: "\"Industrial Training\" <mail@example.test>" });
    await expect(saveConnection("email", "email-not-ticked", ORIGIN, admin.userId)).rejects.toThrow("not ticked");
  });

  it("notices when Google takes the permission back, and sends nothing", async () => {
    const team = await approved("a", 0);
    await saveConnection("email", "email-code", ORIGIN, admin.userId);
    mail.revoked = true;
    await expect(send(team.id)).rejects.toThrow("not connected");
    expect((await placement(team.id)).emailedAt).toBeNull();
  });
});

describe("email to a company", () => {
  it("introduces the students and moves the team to the next step", async () => {
    await getDb().update(staff).set({ displayName: "Invented Teacher", designation: "Lecturer" });
    const team = await approved("a", 0, [1]);
    await send(team.id);
    const email = readMail(mail.sent[0]!);
    expect(email).toMatchObject({ to: "hr@example.test", subject: "Industrial attachment for our students at Invented Company" });
    expect(email.body).toContain("Dear Contact,");
    expect(email.body).toContain("1. O'Invented রহিম (ID 990001)\n2. Invented Student 2 (ID 990002)");
    expect(email.body).toContain("Planned dates: 10 Jan 2031 to 30 Jan 2031");
    expect(email.body).toContain("Invented Teacher\nLecturer");
    expect(await listTeams(semester.id)).toMatchObject([{ steps: { emailedAt: expect.any(Date) } }]);
    expect((await prepareCompanyEmail(semester, team.id, [], admin.userId))!.kind).toBeNull();
  });

  it("is sent once, even after several clicks at the same moment", async () => {
    const team = await approved("a", 0);
    const email = await prepare(team.id);
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => sendCompanyEmail(semester.id, email, admin.userId)));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
    await expect(sendCompanyEmail(semester.id, email, admin.userId)).rejects.toThrow("already sent");
    await expect(markAsSent(semester.id, email, admin.userId)).rejects.toThrow("already sent");
  });

  it("needs a verified company and an approved team", async () => {
    const team = await approved("a", 0, [], {}, false);
    const email = companyEmailSchema.parse({ kind: "company", teamIds: [team.id], to: "a@example.test", subject: "x", body: "y" });
    await expect(sendCompanyEmail(semester.id, email, admin.userId)).rejects.toThrow("verified");
    await undoApproval(semester.id, team.id, false, admin);
    await expect(sendCompanyEmail(semester.id, email, admin.userId)).rejects.toThrow();
    expect(mail.sent).toEqual([]);
  });

  it("shows why sending failed, can be tried again, and can be marked as sent", async () => {
    const team = await approved("a", 0);
    mail.next = { status: 403, reason: "domainPolicy" };
    await expect(send(team.id)).rejects.toThrow("administrator");
    mail.next = { status: 403, reason: "accessNotConfigured" };
    await expect(send(team.id)).rejects.toThrow("Gmail API is turned off");
    mail.next = { status: 429, reason: "userRateLimitExceeded" };
    await expect(send(team.id)).rejects.toThrow("sending limit");
    expect((await placement(team.id)).emailedAt).toBeNull();
    expect((await listEmails(team.id)).map(({ state }) => state)).toEqual(["failed", "failed", "failed"]);
    await markAsSent(semester.id, await prepare(team.id), admin.userId);
    expect(mail.sent).toEqual([]);
    expect((await placement(team.id)).emailedAt).not.toBeNull();
    expect((await listEmails(team.id))[0]).toMatchObject({ state: "by-hand" });
  });

  it("never repeats an email by itself when Google did not answer", async () => {
    const [a, b] = [await approved("a", 0), await approved("b", 1)];
    for (const { id } of [a, b]) {
      mail.next = "silence";
      await expect(send(id)).rejects.toThrow("Sent folder");
      await expect(send(id)).rejects.toThrow("already sent");
    }
    expect(mail.sent).toHaveLength(2);
    const [first] = await listEmails(a.id);
    expect(first).toMatchObject({ state: "unclear", needsAnswer: true });
    await settleEmail(semester.id, first!.id, true);
    await expect(settleEmail(semester.id, first!.id, false)).rejects.toThrow("already answered");
    expect((await placement(a.id)).emailedAt).not.toBeNull();
    await settleEmail(semester.id, (await listEmails(b.id))[0]!.id, false);
    await send(b.id);
    expect(mail.sent).toHaveLength(3);
  });

  it("asks a person when the server stopped in the middle", async () => {
    const team = await approved("a", 0);
    await send(team.id);
    await getDb().update(emails).set({ state: "sending" });
    expect(await listEmails(team.id)).toMatchObject([{ needsAnswer: false }]);
    await getDb().update(emails).set({ createdAt: new Date(Date.now() - 180_000) });
    expect(await listEmails(team.id)).toMatchObject([{ needsAnswer: true }]);
  });

  it("introduces several teams of one company together, but never another company", async () => {
    const a = await approved("a", 0);
    const saved = { company: { kind: "saved", id: (await placement(a.id)).companyId } };
    const b = await approved("b", 1, [], { ...saved, startsOn: "2031-03-01", endsOn: "2031-03-20" });
    const c = await approved("c", 2, [], { company: { kind: "new", name: "Blue Labs", website: "", address: "R" } });
    const alone = await prepareCompanyEmail(semester, a.id, [], admin.userId);
    expect(alone).toMatchObject({ others: [{ id: b.id, name: "Group 02" }], chosenIds: [a.id] });
    expect((await prepareCompanyEmail(semester, a.id, [b.id, c.id], admin.userId))!.chosenIds).toEqual([a.id, b.id]);
    const wrong = { ...(await prepare(a.id)), teamIds: [a.id, c.id] };
    await expect(sendCompanyEmail(semester.id, wrong, admin.userId)).rejects.toThrow("same company");

    const together = await prepare(a.id, [b.id]);
    const results = await Promise.allSettled([sendCompanyEmail(semester.id, together, admin.userId), send(b.id)]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
    expect(together.body).toContain("Group 02, 1 Mar 2031 to 20 Mar 2031:\n1. Invented Student 2 (ID 990002)");
  });

  it("offers a reminder after five days without a reply, once each time", async () => {
    const team = await approved("a", 0);
    await send(team.id);
    await later(4);
    expect((await prepareCompanyEmail(semester, team.id, [], admin.userId))!.kind).toBeNull();
    expect(await listTeams(semester.id, "no-reply")).toEqual([]);
    await later(1);
    expect(await listTeams(semester.id, "no-reply")).toHaveLength(1);
    const reminder = await prepare(team.id);
    expect(reminder).toMatchObject({ kind: "reminder", subject: expect.stringContaining("Reminder") });
    const results = await Promise.allSettled([1, 2].map(() => sendCompanyEmail(semester.id, reminder, admin.userId)));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const after = await placement(team.id);
    expect(after.lastEmailAt!.getTime()).toBeGreaterThan(after.emailedAt!.getTime());
    await later(5);
    await send(team.id);
    expect(mail.sent).toHaveLength(3);
    await later(5);
    await step(team.id, "confirmed");
    expect(await listTeams(semester.id, "no-reply")).toEqual([]);
  });

  it("can't be sent from another semester or in an archived one", async () => {
    const team = await approved("a", 0);
    const email = await prepare(team.id);
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    await expect(sendCompanyEmail(other!.id, email, admin.userId)).rejects.toThrow("does not exist");
    expect(await prepareCompanyEmail(other!, team.id, [], admin.userId)).toBeNull();
    await archiveSemester(semester.id, admin.userId);
    await expect(sendCompanyEmail(semester.id, email, admin.userId)).rejects.toThrow("archived");
    await expect(step(team.id, "confirmed")).rejects.toThrow("archived");
    expect(mail.sent).toEqual([]);
  });
});

describe("steps", () => {
  it("follow their order and can be taken back one by one", async () => {
    const team = await approved("a", 0);
    await expect(step(team.id, "confirmed")).rejects.toThrow("changed in the meantime");
    await send(team.id);
    await expect(step(team.id, "collected")).rejects.toThrow("changed in the meantime");
    for (const name of ["confirmed", "documents-ready", "collected"] as const) await step(team.id, name);
    await expect(step(team.id, "confirmed", false)).rejects.toThrow("changed in the meantime");
    for (const name of ["collected", "documents-ready", "confirmed"] as const) await step(team.id, name, false);
    expect(await placement(team.id)).toMatchObject({ emailedAt: expect.any(Date), confirmedAt: null, documentsReadyAt: null, collectedAt: null });
  });

  it("start again with a new company after the first one declined", async () => {
    const team = await approved("a", 0);
    await send(team.id);
    await step(team.id, "declined");
    const next = placementSchema.parse({
      company: { kind: "new", name: "Second Company", website: "", address: "Road 2" }, contactName: "C", contactDesignation: "D",
      contactEmail: "c@example.test", contactPhone: "01000000002", typeOfWork: "W", startsOn: "2031-02-01", endsOn: "2031-02-28",
    });
    await askForCompany(next, team.viewer.userId);
    const [request] = await listRequests(team.id);
    await approveRequest(semester.id, team.id, request!.id, true, admin.userId);
    expect(await placement(team.id)).toMatchObject({ companyName: "Second Company", emailedAt: null, declinedAt: null });
    await send(team.id);
    expect(mail.sent.map((message) => readMail(message).to)).toEqual(["hr@example.test", "c@example.test"]);
  });

  it("warns before an approval is undone after the email", async () => {
    const team = await approved("a", 0);
    await send(team.id);
    await expect(undoApproval(semester.id, team.id, false, admin)).rejects.toThrow("emailed in the meantime");
    await undoApproval(semester.id, team.id, true, admin);
    expect(await listTeams(semester.id, "pending")).toHaveLength(1);
  });
});

describe("automatic emails", () => {
  it("tell the leader about each decision once", async () => {
    const team = await approved("a", 0);
    await Promise.all([1, 2, 3].map(() => notifyLeaders("approved", semester.id, [team.id], ORIGIN)));
    expect(mail.sent.map(readMail)).toMatchObject([{ to: "a@example.test", subject: "Your team is approved: Group 01" }]);
    expect(readMail(mail.sent[0]!).body).toContain(`${ORIGIN}/continue`);
    await notifyLeaders("documents", semester.id, [team.id], ORIGIN);
    expect(mail.sent).toHaveLength(1);
    await send(team.id);
    await step(team.id, "confirmed");
    await step(team.id, "documents-ready");
    await notifyLeaders("documents", semester.id, [team.id], ORIGIN);
    expect(readMail(mail.sent.at(-1)!).subject).toBe("Your documents are ready");
  });

  it("give the reason of a rejection, and never write to a team of another semester", async () => {
    const viewer = await leader("a");
    await registerTeam(form(await quickPhoto(viewer), 0), viewer, "x");
    const { team } = (await findOwnTeam(viewer.userId))!;
    await rejectTeams(semester.id, { ids: [team.id], reason: "The dates are wrong" }, admin);
    await notifyLeaders("rejected", crypto.randomUUID(), [team.id], ORIGIN);
    expect(mail.sent).toEqual([]);
    await notifyLeaders("rejected", semester.id, [team.id], ORIGIN);
    expect(readMail(mail.sent[0]!).body).toContain("The dates are wrong");
  });

  it("never stop a decision when Gmail fails or is missing", async () => {
    const team = await approved("a", 0);
    mail.next = { status: 403, reason: "forbidden" };
    await notifyLeaders("approved", semester.id, [team.id], ORIGIN);
    expect(await listEmails(team.id)).toMatchObject([{ kind: "approved", state: "failed", needsAnswer: false }]);
    await getDb().delete(googleConnections).where(eq(googleConnections.purpose, "email"));
    await notifyLeaders("approved", semester.id, [team.id], ORIGIN);
    expect(await listEmails(team.id)).toHaveLength(1);
  });

  it("alert the admins of the semester once when registration is paused", async () => {
    const [mine, foreign] = [await person("teacher", "teacher"), await person("foreign", "teacher")];
    await getDb().insert(semesterTeachers).values({ semesterId: semester.id, userId: mine.userId });
    await alertPaused(ORIGIN);
    expect(mail.sent).toEqual([]);
    await getDb().update(semesters).set({ registrationPausedAt: new Date() });
    await Promise.all([alertPaused(ORIGIN), alertPaused(ORIGIN)]);
    await alertPaused(ORIGIN);
    expect(mail.sent).toHaveLength(1);
    const { to } = readMail(mail.sent[0]!);
    expect(to).toContain(admin.email);
    expect(to).toContain(mine.email);
    expect(to).not.toContain(foreign.email);
  });
});

describe("printed forms", () => {
  const letter = makeWord([["{{date}}"], ["{{company}}, {{address}}"], ["I recommend {{stu", "dents}} for training."]]);
  const marks = makeWord([["Name: {{student}}"], ["ID: ____"]]);
  const save = (kind: Parameters<typeof saveFormFile>[1], data: Buffer) => saveFormFile(semester.id, kind, { name: `${kind}.docx`, data }, admin.userId);

  it("fill the letter once for a team, and the mark sheet once for each student", async () => {
    const team = await approved("a", 0, [1, 2], { company: { kind: "new", name: "A & B <Ltd>", website: "", address: "Road 1" } });
    await save("letter", letter);
    await save("marks", marks);
    await savePadMargin(semester.id, 50, admin.userId);
    const fresh = (await getDb().select().from(semesters))[0]!;
    const filled = (await fillTeamForm(fresh, "letter", team.id))!;
    expect(filled.name).toBe("Group 01 - Application letter.docx");
    const [date, company, text] = readWord(filled.data);
    expect(date).toMatch(/^\d{2}-\d{2}-\d{4}$/);
    expect(company).toBe("A &amp; B &lt;Ltd&gt;, Road 1");
    expect(text).toBe("I recommend O'Invented রহিম (ID 990001), Invented Student 2 (ID 990002), Invented Student 3 (ID 990003) for training.");
    const sheets = (await fillTeamForm(fresh, "marks", team.id))!;
    expect(readWord(sheets.data).filter(Boolean)).toEqual([
      "Name: O'Invented রহিম", "ID: ____", "Name: Invented Student 2", "ID: ____", "Name: Invented Student 3", "ID: ____",
    ]);
    expect(readXml(sheets.data).match(/w:top="2835"/g)).toHaveLength(3);
  });

  it("exist only for approved teams of this semester", async () => {
    const team = await approved("a", 0);
    expect(await fillTeamForm(semester, "letter", team.id)).toBeNull();
    await save("letter", letter);
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    expect(await fillTeamForm(other!, "letter", team.id)).toBeNull();
    expect(await fillTeamForm(semester, "letter", "not-an-id")).toBeNull();
    await undoApproval(semester.id, team.id, false, admin);
    expect(await fillTeamForm(semester, "letter", team.id)).toBeNull();
  });

  it("refuse a file that the app could not fill in", async () => {
    await expect(save("letter", makeWord([["No words"]]))).rejects.toThrow("{{students}}");
    await expect(save("letter", makeWord([["{{students}} {{nonsense}}"]]))).rejects.toThrow("{{nonsense}}");
    await expect(save("marks", Buffer.from("%PDF-1.7"))).rejects.toThrow("not a Word file");
    await save("rubrics", Buffer.from("%PDF-1.7 invented"));
    expect(await readFormFile(semester.id, "rubrics")).toMatchObject({ mimeType: "application/pdf" });
  });

  it("and the email texts are copied to a new semester", async () => {
    await save("letter", letter);
    await savePadMargin(semester.id, 45, admin.userId);
    await saveTemplate(semester.id, "company", { subject: "Mine", body: "Text" }, admin.userId);
    const values = semesterSchema.parse({
      name: "Next", courseCode: "XYZ 1234", registrationOpensAt: "", registrationClosesAt: "", documentsDueAt: "", registrationSwitch: "closed", registrationsPerHour: "30",
    });
    const id = await createSemester(values, admin.userId);
    expect(await listFormFiles(id)).toMatchObject([{ kind: "letter", name: "letter.docx" }]);
    expect(await getTemplate(id, "company")).toEqual({ subject: "Mine", body: "Text" });
    expect((await getDb().select().from(semesters).where(eq(semesters.id, id)))[0]!.padTopMargin).toBe(45);
    await saveTemplate(id, "company", null, admin.userId);
    expect((await getTemplate(id, "company")).subject).toContain("{{company}}");
    expect((await getTemplate(semester.id, "company")).subject).toBe("Mine");
  });
});
