import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { placementSchema } from "@/lib/registration";
import type { FormKind } from "@/lib/forms";
import { getDb } from "@/server/db";
import { activityLog, semesters, semesterTeachers, staff, teamPlacements } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { approveRequest, askForCompany, listRequests } from "@/server/services/change-requests";
import { asPdf, emptyForm, fillForms, saveHead, saveLetterTeacher } from "@/server/services/forms";
import { findOwnTeam, registerTeam } from "@/server/services/registration";
import { setLocked } from "@/server/services/semesters";
import { markEmailed, setStep } from "@/server/services/steps";
import { approveTeam, listTeams, undoApproval } from "@/server/services/teams";
import { updateAppDetails } from "@/server/services/settings";
import { useTestDatabase } from "../support/database";
import { makeWord, readWord, readXml } from "../support/docx";
import { drive } from "../support/fake-drive";
import "../support/fake-google";
import { form, leader, person, prepareSemester, quickPhoto, semester } from "../support/registration";

const simple = new Map<FormKind, Buffer>();
vi.mock("@/server/form-files", async (original) => {
  const real = await original<typeof import("@/server/form-files")>();
  return { readForm: async (kind: FormKind) => simple.get(kind) ?? real.readForm(kind) };
});

let database: Awaited<ReturnType<typeof useTestDatabase>>;
let admin: Viewer;
beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await getDb().execute(sql`TRUNCATE app_settings CASCADE`);
  await prepareSemester();
  admin = await person("owner", "super");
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
const step = (teamId: string, name: Parameters<typeof setStep>[2], done = true) => setStep(semester.id, teamId, name, done, admin.userId);
const later = (days: number) => getDb().execute(sql`UPDATE team_placements SET emailed_at = emailed_at - make_interval(days => ${days})`);

describe("steps", () => {
  it("start with one press, also when the company is not verified yet", async () => {
    const team = await approved("a", 0, [], {}, false);
    const results = await Promise.allSettled([1, 2, 3].map(() => step(team.id, "emailed")));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(await listTeams(semester.id)).toMatchObject([{ companyVerified: false, steps: { emailedAt: expect.any(Date) } }]);
    await step(team.id, "emailed", false);
    expect((await placement(team.id)).emailedAt).toBeNull();
  });

  it("follow their order and can be taken back one by one", async () => {
    const team = await approved("a", 0);
    await expect(step(team.id, "confirmed")).rejects.toThrow("changed in the meantime");
    const order = ["emailed", "confirmed", "documents-ready", "collected"] as const;
    for (const name of order) await step(team.id, name);
    await expect(step(team.id, "confirmed", false)).rejects.toThrow("changed in the meantime");
    for (const name of [...order].reverse()) await step(team.id, name, false);
    expect(await placement(team.id)).toMatchObject({ emailedAt: null, confirmedAt: null, documentsReadyAt: null, collectedAt: null });
  });

  it("show teams without a reply after five days", async () => {
    const team = await approved("a", 0);
    await step(team.id, "emailed");
    await later(4);
    expect(await listTeams(semester.id, "no-reply")).toEqual([]);
    await later(1);
    expect(await listTeams(semester.id, "no-reply")).toHaveLength(1);
    await step(team.id, "confirmed");
    expect(await listTeams(semester.id, "no-reply")).toEqual([]);
  });

  it("start again with a new company after the first one declined", async () => {
    const team = await approved("a", 0);
    await step(team.id, "emailed");
    await step(team.id, "declined");
    const next = placementSchema.parse({
      company: { kind: "new", name: "Second Company", website: "", address: "Road 2" }, contactName: "C", contactDesignation: "D",
      contactEmail: "c@example.test", contactPhone: "01000000002", typeOfWork: "W", startsOn: "2031-02-01", endsOn: "2031-02-28",
    });
    await askForCompany(next, team.viewer.userId);
    const [request] = await listRequests(team.id);
    await approveRequest(semester.id, team.id, request!.id, true, admin.userId);
    expect(await placement(team.id)).toMatchObject({ companyName: "Second Company", emailedAt: null, declinedAt: null });
  });

  it("warn before an approval is undone after the email, and stay inside their semester", async () => {
    const team = await approved("a", 0);
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    await expect(setStep(other!.id, team.id, "emailed", true, admin.userId)).rejects.toThrow("does not exist");
    await step(team.id, "emailed");
    await expect(undoApproval(semester.id, team.id, false, admin)).rejects.toThrow("emailed in the meantime");
    await undoApproval(semester.id, team.id, true, admin);
    await expect(step(team.id, "confirmed")).rejects.toThrow("changed in the meantime");
    await setLocked(semester.id, true, admin.userId);
    await expect(step(team.id, "emailed")).rejects.toThrow("locked");
  });
});

describe("one email for several groups", () => {
  const at = (name: string) => ({ company: { kind: "new", name, website: "", address: "Road 1" } });
  const mark = (ids: string[]) => markEmailed(semester.id, ids, admin.userId);
  const log = () => getDb().select().from(activityLog).where(eq(activityLog.action, "Emailed a company"));

  it("marks all of them at once, also in another spelling, and keeps the time of one that was emailed before", async () => {
    const [a, b, c] = [await approved("a", 0, [], at("Vanilla Ltd.")), await approved("b", 1, [], at("vanilla")), await approved("c", 2, [], at("Vanilla Ltd."))];
    await step(a.id, "emailed");
    await later(3);
    const before = (await placement(a.id)).emailedAt;
    // A double click, and two teachers with the groups in another order.
    await Promise.all([mark([a.id, b.id, c.id]), mark([c.id, b.id, a.id])]);
    expect((await placement(a.id)).emailedAt).toEqual(before);
    for (const { id } of [b, c]) expect((await placement(id)).emailedAt).toEqual(expect.any(Date));
    expect(await log()).toHaveLength(3);
    // From here on, each group goes its own way.
    await step(b.id, "confirmed");
    await step(c.id, "declined");
    expect(await placement(a.id)).toMatchObject({ confirmedAt: null, declinedAt: null });
  });

  it("marks none when one of them does not fit", async () => {
    const [a, b, other] = [await approved("a", 0, [], at("Vanilla")), await approved("b", 1, [], at("Vanilla")), await approved("c", 2, [], at("Another Company"))];
    const none = async () => expect(await log()).toEqual([]);
    await expect(mark([a.id, b.id, other.id])).rejects.toThrow("changed in the meantime, so no group was marked");
    await none();
    await undoApproval(semester.id, b.id, false, admin);
    await expect(mark([a.id, b.id])).rejects.toThrow("Group 02 has changed");
    await none();
    const [elsewhere] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    await expect(markEmailed(elsewhere!.id, [a.id], admin.userId)).rejects.toThrow("does not exist");
    await setLocked(semester.id, true, admin.userId);
    await expect(mark([a.id])).rejects.toThrow("locked");
    await none();
  });
});

describe("printed forms", () => {
  const letter = makeWord([["{{date}}"], ["{{company}}, {{address}}"], ["I recommend {{stu", "dents}} for training."]]);
  const marks = makeWord([["Name: {{student}}"], ["ID: ____"]]);
  /** Uses a simple form instead of the real one, so that the tests can read what was filled in. */
  const use = (kind: FormKind, data: Buffer) => simple.set(kind, data);
  beforeEach(() => simple.clear());

  it("fill the letter once for a team, and the mark sheet once for each student", async () => {
    const team = await approved("a", 0, [1, 2], { company: { kind: "new", name: "A & B <Ltd>", website: "", address: "Road 1" } });
    use("letter", letter);
    use("marks", marks);
    const fresh = (await getDb().select().from(semesters))[0]!;
    const filled = (await fillForms(fresh, "letter", team.id))!;
    expect(filled.name).toBe("Group 01 - Application letter.docx");
    const [date, company, text] = readWord(filled.data);
    expect(date).toMatch(/^\d{2}-\d{2}-\d{4}$/);
    expect(company).toBe("A &amp; B &lt;Ltd&gt;, Road 1");
    expect(text).toBe("I recommend O'Invented রহিম (ID 990001), Invented Student 2 (ID 990002), Invented Student 3 (ID 990003) for training.");
    const sheets = (await fillForms(fresh, "marks", team.id))!;
    expect(readWord(sheets.data).filter(Boolean)).toEqual([
      "Name: O'Invented রহিম", "ID: ____", "Name: Invented Student 2", "ID: ____", "Name: Invented Student 3", "ID: ____",
    ]);
    expect(readXml(sheets.data).match(/w:top="1440"/g)).toHaveLength(3);
  });

  it("fill the ID, the semester, the course and the first course teacher into the mark sheet", async () => {
    const team = await approved("a", 0);
    use("marks", makeWord([["{{student}} {{student_id}}"], ["{{semester}}, {{course_title}}, {{course_code}}"], ["{{coordinator}}, {{coordinator_title}}"]]));
    await updateAppDetails({ title: "Invented Course", department: "" }, admin.userId);
    const filled = async () => readWord((await fillForms((await getDb().select().from(semesters))[0]!, "marks", team.id))!.data);
    // Without a teacher, the line can be filled in by hand.
    expect((await filled()).slice(0, 3)).toEqual(["O'Invented রহিম 990001", "Invented, Invented Course, XYZ 1234", `${"_".repeat(24)}, ${"_".repeat(24)}`]);
    const [first, second] = [await person("first", "teacher"), await person("second", "teacher")];
    await getDb().update(staff).set({ displayName: "First Teacher", designation: "Lecturer" }).where(eq(staff.userId, first.userId));
    await getDb().insert(semesterTeachers).values([second, first].map(({ userId }) => ({ semesterId: semester.id, userId })));
    expect((await filled())[2]).toBe("First Teacher, Lecturer");
    // Another person may sign the letter. The coordinator stays the same.
    await saveLetterTeacher(semester.id, second.userId, admin.userId);
    expect((await filled())[2]).toBe("First Teacher, Lecturer");
  });

  it("take the course teacher of the semester and the Head from the settings", async () => {
    const team = await approved("a", 0);
    use("letter", makeWord([["{{students}}"], ["{{teacher}}, {{teacher_title}}"], ["{{head}}, {{head_title}}"]]));
    const signed = async () => readWord((await fillForms((await getDb().select().from(semesters))[0]!, "letter", team.id))!.data).slice(1);
    await expect(signed()).rejects.toThrow("the name of the course teacher, the designation of the course teacher, the name of the Head");

    const teacher = await person("teacher", "teacher");
    await getDb().update(staff).set({ displayName: "Invented Teacher", designation: "Lecturer" }).where(eq(staff.userId, teacher.userId));
    await getDb().insert(semesterTeachers).values({ semesterId: semester.id, userId: teacher.userId });
    await expect(signed()).rejects.toThrow("still needs the name of the Head");
    await saveHead({ name: "Dr. Invented Head", title: "Professor and Head" }, admin.userId);
    expect(await signed()).toEqual(["Invented Teacher, Lecturer", "Dr. Invented Head, Professor and Head"]);

    const another = await person("another", "teacher");
    await getDb().update(staff).set({ displayName: "Another Teacher", designation: "Professor" }).where(eq(staff.userId, another.userId));
    await saveLetterTeacher(semester.id, another.userId, admin.userId);
    expect(await signed()).toEqual(["Another Teacher, Professor", "Dr. Invented Head, Professor and Head"]);
    await saveLetterTeacher(semester.id, null, admin.userId);
    expect((await signed())[0]).toBe("Invented Teacher, Lecturer");
    await expect(saveLetterTeacher(semester.id, crypto.randomUUID(), admin.userId)).rejects.toThrow("not in the list");

    // A name that was typed before the list existed still works, and a chosen person replaces it.
    await getDb().update(semesters).set({ letterTeacher: "Typed Name", letterTeacherTitle: "Lecturer" });
    expect((await signed())[0]).toBe("Typed Name, Lecturer");
    await saveLetterTeacher(semester.id, another.userId, admin.userId);
    await getDb().delete(staff).where(eq(staff.userId, another.userId));
    expect((await signed())[0]).toBe("Invented Teacher, Lecturer");
  });

  it("fill one file for all groups, and become a PDF without leaving anything in Drive", async () => {
    use("letter", letter);
    use("marks", marks);
    await approved("a", 0, [1]);
    await approved("b", 2, [], { company: { kind: "new", name: "Blue Labs", website: "", address: "R" } });
    const all = (await fillForms(semester, "letter", "all"))!;
    expect(all.name).toBe("All groups - Application letter.docx");
    const text = readWord(all.data).join("|");
    expect(text).toContain("O'Invented রহিম (ID 990001), Invented Student 2 (ID 990002)");
    expect(text.indexOf("Blue Labs")).toBeGreaterThan(text.indexOf("Invented Company"));
    expect(readWord((await fillForms(semester, "marks", "all"))!.data).filter((row) => row.startsWith("Name:"))).toHaveLength(3);

    const before = drive.items.size;
    const pdf = await asPdf(all);
    expect(pdf).toMatchObject({ name: "All groups - Application letter.pdf", mimeType: "application/pdf" });
    expect(Buffer.from(pdf.data).toString()).toMatch(/^%PDF/);
    expect(drive.items.size).toBe(before);
    drive.revoked = true;
    await expect(asPdf(all)).rejects.toThrow("not connected");
  });

  it("exist only for approved teams of this semester", async () => {
    const team = await approved("a", 0);
    use("letter", letter);
    expect(await fillForms(semester, "letter", team.id)).not.toBeNull();
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    expect(await fillForms(other!, "letter", team.id)).toBeNull();
    expect(await fillForms(semester, "letter", "not-an-id")).toBeNull();
    await undoApproval(semester.id, team.id, false, admin);
    expect(await fillForms(semester, "letter", team.id)).toBeNull();
  });

  it("come from the folder of the app, and the real ones can be filled in", async () => {
    const team = await approved("a", 0, [1]);
    await saveHead({ name: "Dr. Invented Head", title: "Professor" }, admin.userId);
    const teacher = await person("teacher", "teacher");
    await getDb().update(staff).set({ displayName: "Invented Teacher", designation: "Lecturer" }).where(eq(staff.userId, teacher.userId));
    await getDb().insert(semesterTeachers).values({ semesterId: semester.id, userId: teacher.userId });
    const text = async (kind: "letter" | "marks") => readWord((await fillForms(semester, kind, team.id))!.data).join("\n");
    for (const word of ["O'Invented রহিম (ID 990001), Invented Student 2 (ID 990002)", "Invented Company", "Invented Teacher", "Dr. Invented Head"]) expect(await text("letter")).toContain(word);
    const marks = await text("marks");
    for (const word of ["Student ID: 990001", "Student ID: 990002", "Semester: Invented", "Course Code: XYZ 1234", "Coordinator: Invented Teacher", "Designation: Lecturer"]) expect(marks).toContain(word);
    expect((await text("letter")) + marks).not.toContain("{{");
    expect(await emptyForm("rubrics")).toMatchObject({ name: "3-Rubrics-Page.docx" });
  });
});
