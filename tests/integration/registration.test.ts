import { count, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { registrationSchema } from "@/lib/registration";
import { encryptSecret } from "@/server/crypto/vault";
import { getDb } from "@/server/db";
import {
  activityLog, companies, courseAccess, files, googleConnections, googleCredentials, rateLimits, semesters, staff, studentLocks, students,
  teamMembers, teamPlacements, teams, users,
} from "@/server/db/schema";
import { findViewer, type Viewer } from "@/server/services/accounts";
import { finishUpload, findFile } from "@/server/services/files";
import { enterCourseCode, getRegistration, listTeams, registerTeam, searchStudents, startIdCardUpload } from "@/server/services/registration";
import { resumeRegistration, semesterSchema, updateSemester } from "@/server/services/semesters";
import { removeStudent } from "@/server/services/students";
import { useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import { client } from "../support/invented";
import "../support/fake-google";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
let database: Awaited<ReturnType<typeof useTestDatabase>>;
let semester: typeof semesters.$inferSelect;
let people: { id: string; studentId: string }[];

beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());

beforeEach(async () => {
  const db = getDb();
  await db.execute(sql`TRUNCATE google_connections, google_credentials, drive_folders, files, users, staff, semesters, students, companies, activity_log, rate_limits CASCADE`);
  await db.insert(googleCredentials).values({ clientId: client.clientId, encryptedSecret: encryptSecret(client.clientSecret, "google-client-secret") });
  await db.insert(googleConnections).values({
    purpose: "drive",
    accountId: "id-of-drive@example.test",
    email: "drive@example.test",
    encryptedToken: encryptSecret("drive-refresh", "google-drive-token"),
  });
  [semester] = (await db.insert(semesters).values({ name: "Invented", courseCode: "XYZ 1234", registrationSwitch: "open" }).returning()) as [typeof semester];
  people = await db
    .insert(students)
    .values(Array.from({ length: 30 }, (_, i) => ({ semesterId: semester.id, studentId: String(990001 + i), name: i === 0 ? "O'Invented রহিম" : `Invented Student ${i + 1}` })))
    .returning({ id: students.id, studentId: students.studentId });
  drive.items.clear();
  drive.sessions.clear();
  Object.assign(drive, { revoked: false, failures: [], requests: [], email: "drive@example.test" });
});

async function person(name: string, role?: "super" | "teacher"): Promise<Viewer> {
  const [user] = await getDb().insert(users).values({ email: `${name}@example.test`, name }).returning();
  if (role) await getDb().insert(staff).values({ userId: user!.id, isSuperAdmin: role === "super" });
  return (await findViewer(user!.id))!;
}
async function leader(name: string) {
  const viewer = await person(name);
  await enterCourseCode("xyz-1234", viewer.userId);
  return viewer;
}
async function photo(viewer: Viewer) {
  const { fileId, uploadUrl } = await startIdCardUpload({ name: "a.png", type: "image/png", size: PNG.length }, viewer, "https://app.example.test");
  await fetch(uploadUrl, { method: "PUT", body: new Uint8Array(PNG) });
  await finishUpload(fileId, viewer.userId);
  return fileId;
}
/** A photo that was already checked, without the slow way through Drive. */
async function quickPhoto(viewer: Viewer) {
  const [row] = await getDb()
    .insert(files)
    .values({
      kind: "id-card", semesterId: semester.id, uploadedBy: viewer.userId, accountId: "x", driveId: crypto.randomUUID(), folderId: "x",
      name: "x.png", mimeType: "image/png", size: 1, checkedAt: new Date(),
    })
    .returning();
  return row!.id;
}
const form = (idCardId: string, own = 0, members: number[] = [], change: object = {}) =>
  registrationSchema.parse({
    leaderId: people[own]!.id, phone: "01000000000", memberIds: members.map((i) => people[i]!.id), canTakeMore: true, idCardId,
    company: { kind: "new", name: "Invented Company", website: "example.com", address: "Invented Road 1" },
    contactName: "Contact", contactDesignation: "HR", contactEmail: "hr@example.test", contactPhone: "01000000001",
    typeOfWork: "Work", startsOn: "2031-01-10", endsOn: "2031-01-30", ...change,
  });
const total = async (table: typeof teams | typeof teamMembers | typeof teamPlacements) => (await getDb().select({ n: count() }).from(table))[0]!.n;

describe("course code", () => {
  it("blocks the account for 30 minutes after five wrong codes, also for the right one", async () => {
    const { userId } = await person("a");
    for (let i = 0; i < 5; i++) await expect(enterCourseCode("wrong 1", userId)).rejects.toThrow("not correct");
    await expect(enterCourseCode("XYZ 1234", userId)).rejects.toThrow("wait 30 minutes");
    const back = (minutes: number) =>
      getDb().update(rateLimits).set({ startedAt: sql`now() - make_interval(mins => ${minutes})` });
    await back(29);
    await expect(enterCourseCode("XYZ 1234", userId)).rejects.toThrow("wait 30 minutes");
    await back(31);
    await enterCourseCode("XYZ 1234", userId);
    expect(await getRegistration(userId)).toMatchObject({ step: "form" });
  });

  it("counts the 30 minutes from the fifth wrong code, not from the first", async () => {
    const { userId } = await person("a");
    for (let i = 0; i < 4; i++) await expect(enterCourseCode("wrong 1", userId)).rejects.toThrow();
    await getDb().update(rateLimits).set({ startedAt: sql`now() - interval '29 minutes'` });
    await expect(enterCourseCode("wrong 1", userId)).rejects.toThrow("not correct");
    await getDb().update(rateLimits).set({ startedAt: sql`started_at - interval '20 minutes'` });
    await expect(enterCourseCode("XYZ 1234", userId)).rejects.toThrow("wait 30 minutes");
  });

  it("lets only five of many guesses at the same moment through", async () => {
    const { userId } = await person("a");
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => enterCourseCode("wrong 1", userId)));
    const messages = results.map((result) => String((result as PromiseRejectedResult).reason));
    expect(messages.filter((text) => text.includes("not correct"))).toHaveLength(5);
  });

  it("has to be entered again after the code was changed", async () => {
    const viewer = await leader("a");
    const owner = await person("owner", "super");
    const values = (courseCode: string) =>
      semesterSchema.parse({ name: "Invented", courseCode, registrationOpensAt: "", registrationClosesAt: "", documentsDueAt: "", registrationSwitch: "open", registrationsPerHour: 30 });
    await updateSemester(semester.id, values("xyz1234"), owner.userId);
    expect(await getRegistration(viewer.userId)).toMatchObject({ step: "form" });
    await updateSemester(semester.id, values("NEW 777"), owner.userId);
    expect(await getRegistration(viewer.userId)).toEqual({ step: "code" });
    await expect(searchStudents("9900", viewer.userId)).rejects.toThrow("code has changed");
  });
});

describe("student search", () => {
  it("needs the course code and 3 characters, and returns at most 10 students with ID and name", async () => {
    const stranger = await person("stranger");
    await expect(searchStudents("9900", stranger.userId)).rejects.toThrow("course code");
    expect(await getRegistration(stranger.userId)).toEqual({ step: "code" });
    const { userId } = await leader("a");
    expect(await searchStudents(" 99 ", userId)).toEqual([]);
    const found = await searchStudents("9900", userId);
    expect(found).toHaveLength(10);
    expect(Object.keys(found[0]!).sort()).toEqual(["assigned", "id", "name", "studentId"]);
    expect(await searchStudents("o'inv", userId)).toHaveLength(1);
    expect(await searchStudents("রহিম", userId)).toHaveLength(1);
    expect(await searchStudents("%%%", userId)).toEqual([]);
    expect(await searchStudents("___", userId)).toEqual([]);
  });

  it("does not show students of another semester, and stops after too many searches", async () => {
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    await getDb().insert(students).values({ semesterId: other!.id, studentId: "880001", name: "Other Student" });
    const { userId } = await leader("a");
    expect(await searchStudents("880001", userId)).toEqual([]);
    await getDb().insert(rateLimits).values({ key: `student-search:${userId}`, attempts: 120 }).onConflictDoUpdate({ target: rateLimits.key, set: { attempts: 120 } });
    await expect(searchStudents("9900", userId)).rejects.toThrow("Too many searches");
  });
});

describe("registration", () => {
  it("saves everything, and the leader and the right teachers see it", async () => {
    const viewer = await leader("a");
    const idCard = await photo(viewer);
    await registerTeam(form(idCard, 0, [1, 2]), viewer, "192.0.2.1");
    expect(await getRegistration(viewer.userId)).toMatchObject({ step: "sent", members: [{}, {}, {}], team: { companyName: "Invented Company" } });
    const [team] = await getDb().select().from(teams);
    expect(team).toMatchObject({ submittedEmail: "a@example.test", submittedIp: "192.0.2.1", status: "pending" });
    expect(await listTeams(semester.id)).toMatchObject([{ members: 3, idCard, leader: { studentId: "990001" } }]);
    expect(await getDb().select().from(companies)).toEqual([]);

    expect(await findFile(viewer, idCard)).toBeNull();
    expect(await findFile(await person("teacher", "teacher"), idCard)).toBeNull();
    expect(await findFile(await person("owner", "super"), idCard)).not.toBeNull();
    expect(JSON.stringify(await getDb().select().from(activityLog))).not.toMatch(/0100000000|192\.0\.2/);
  });

  it("allows one registration per account, also after a double click", async () => {
    const viewer = await leader("a");
    const values = form(await quickPhoto(viewer));
    const results = await Promise.allSettled([1, 2, 3].map(() => registerTeam(values, viewer, "x")));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect([await total(teams), await total(teamMembers), await total(teamPlacements)]).toEqual([1, 1, 1]);
  });

  it("lets two waiting teams name the same student, but refuses students of approved teams", async () => {
    const [a, b, c] = [await leader("a"), await leader("b"), await leader("c")];
    await registerTeam(form(await quickPhoto(a), 0, [5]), a, "x");
    await registerTeam(form(await quickPhoto(b), 1, [5]), b, "x");
    const [team] = await getDb().select().from(teams).where(eq(teams.leaderUserId, a.userId));
    await getDb().insert(studentLocks).values({ semesterId: semester.id, studentId: people[5]!.id, teamId: team!.id });
    expect((await searchStudents("990006", c.userId))[0]).toMatchObject({ assigned: true });
    await expect(registerTeam(form(await quickPhoto(c), 2, [5]), c, "x")).rejects.toThrow("990006");
    expect(await total(teams)).toBe(2);
  });

  it("refuses other people's photos and students of another semester, and saves nothing", async () => {
    const [a, b] = [await leader("a"), await leader("b")];
    const foreign = await quickPhoto(a);
    await expect(registerTeam(form(foreign), b, "x")).rejects.toThrow("choose the photo again");
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    const [outsider] = await getDb().insert(students).values({ semesterId: other!.id, studentId: "880001", name: "X" }).returning();
    const values = form(await quickPhoto(b), 0, [], { memberIds: [outsider!.id] });
    await expect(registerTeam(values, b, "x")).rejects.toThrow("not in the list");
    expect([await total(teams), await total(teamMembers)]).toEqual([0, 0]);
  });

  it("refuses the form when registration closed in the meantime", async () => {
    const viewer = await leader("a");
    const values = form(await quickPhoto(viewer));
    await getDb().update(semesters).set({ registrationSwitch: "closed" });
    await expect(registerTeam(values, viewer, "x")).rejects.toThrow("just closed");
    expect(await getRegistration(viewer.userId)).toEqual({ step: "closed", label: "Registration is closed" });
    await getDb().update(semesters).set({ registrationSwitch: "open" });
    await registerTeam(values, viewer, "x");
  });

  it("uses the saved details of a chosen company", async () => {
    const [company] = await getDb().insert(companies).values({ name: "Saved Company", address: "Saved Road" }).returning();
    const viewer = await leader("a");
    await registerTeam(form(await quickPhoto(viewer), 0, [], { company: { kind: "saved", id: company!.id } }), viewer, "x");
    expect(await getDb().select().from(teamPlacements)).toMatchObject([{ companyId: company!.id, companyName: "Saved Company", address: "Saved Road" }]);
  });

  it("pauses when too many teams arrive together, and continues after a super admin resumes", async () => {
    await getDb().update(semesters).set({ registrationsPerHour: 3 });
    const leaders = await Promise.all([0, 1, 2, 3, 4].map((i) => leader(`l${i}`)));
    const forms = await Promise.all(leaders.map(async (viewer, i) => form(await quickPhoto(viewer), i)));
    const results = await Promise.allSettled(leaders.map((viewer, i) => registerTeam(forms[i]!, viewer, "x")));
    const refused = results.flatMap((result, i) => (result.status === "rejected" ? [{ i, text: String(result.reason) }] : []));
    expect(refused).toHaveLength(2);
    for (const { text } of refused) expect(text).toContain("registration is paused");
    const { i } = refused[0]!;
    expect(await getRegistration(leaders[i]!.userId)).toEqual({ step: "closed", label: "Registration is paused" });
    await expect(registerTeam(forms[i]!, leaders[i]!, "x")).rejects.toThrow("registration is paused");
    expect(await getDb().select().from(activityLog).where(eq(activityLog.action, "Paused registration"))).toHaveLength(1);

    await resumeRegistration(semester.id, (await person("owner", "super")).userId);
    await registerTeam(forms[i]!, leaders[i]!, "x");
    expect(await total(teams)).toBe(4);
  });

  it("keeps a student who is named in a team", async () => {
    const viewer = await leader("a");
    await registerTeam(form(await quickPhoto(viewer), 0, [1]), viewer, "x");
    await expect(removeStudent(semester.id, people[1]!.id, viewer.userId)).rejects.toThrow("named in a team");
  });
});

describe("ID card photo", () => {
  it("must be a picture, needs the course code and replaces an unused one", async () => {
    const input = { name: "a.pdf", type: "application/pdf", size: 5 };
    const viewer = await leader("a");
    await expect(startIdCardUpload(input, viewer, "x")).rejects.toThrow("JPG or PNG picture");
    await expect(startIdCardUpload({ ...input, type: "image/png" }, await person("stranger"), "x")).rejects.toThrow("course code");
    const first = await photo(viewer);
    const second = await photo(viewer);
    expect((await getDb().select().from(files)).map(({ id }) => id)).toEqual([second]);
    expect([...drive.items.values()].filter(({ name }) => name === "ID card - a.png")).toHaveLength(1);
    await expect(registerTeam(form(first), viewer, "x")).rejects.toThrow("choose the photo again");
    await registerTeam(form(second), viewer, "x");
    await expect(startIdCardUpload({ ...input, type: "image/png" }, viewer, "x")).rejects.toThrow("already registered");
    expect((await getDb().select().from(files)).map(({ id }) => id)).toContain(second);
  });
});

it("gives course access only once per account", async () => {
  const { userId } = await leader("a");
  await enterCourseCode("XYZ 1234", userId);
  expect(await getDb().select().from(courseAccess)).toHaveLength(1);
});
