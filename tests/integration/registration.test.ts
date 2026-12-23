import { count, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db";
import {
  activityLog, companies, courseAccess, files, rateLimits, semesters, studentLocks, students,
  teamMembers, teamPlacements, teams,
} from "@/server/db/schema";
import { findFile } from "@/server/services/files";
import { enterCourseCode, getRegistration, registerTeam, searchStudents, startIdCardUpload } from "@/server/services/registration";
import { resumeRegistration, semesterSchema, updateSemester } from "@/server/services/semesters";
import { tidyUp } from "@/server/services/tidy";
import { removeStudent } from "@/server/services/students";
import { listTeams, moveStudent } from "@/server/services/teams";
import { useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import { form, leader, people, person, photo, prepareSemester, quickPhoto, semester } from "../support/registration";
import "../support/fake-google";

let database: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(prepareSemester);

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
    expect(await getRegistration(viewer.userId)).toMatchObject({ step: "pending", members: [{}, {}, {}], placement: { companyName: "Invented Company" } });
    const [team] = await getDb().select().from(teams);
    expect(team).toMatchObject({ submittedEmail: "a@example.test", submittedIp: "192.0.2.1", status: "pending" });
    expect(await listTeams(semester.id)).toMatchObject([{ members: 3, leader: { studentId: "990001" } }]);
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

  it("does not count groups made by a teacher as registrations", async () => {
    await getDb().update(semesters).set({ registrationsPerHour: 2 });
    const owner = await person("owner", "super");
    for (const i of [10, 11, 12]) await moveStudent(semester.id, people[i]!.id, "new", owner);
    const viewer = await leader("a");
    await registerTeam(form(await quickPhoto(viewer), 0), viewer, "x");
    expect(await getRegistration(viewer.userId)).toMatchObject({ step: "pending" });
  });

  it("keeps a student who is named in a team", async () => {
    const viewer = await leader("a");
    await registerTeam(form(await quickPhoto(viewer), 0, [1]), viewer, "x");
    await expect(removeStudent(semester.id, people[1]!.id, viewer.userId)).rejects.toThrow("named in a team");
  });
});

describe("ID card photo", () => {
  it("can be replaced also when Drive does not delete the old one at once", async () => {
    const viewer = await leader("a");
    const first = await photo(viewer);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const old = (await getDb().select().from(files))[0]!;
    drive.keep.add(old.driveId);
    const second = await photo(viewer);
    await expect(registerTeam(form(first), viewer, "x")).rejects.toThrow("choose the photo again");
    await registerTeam(form(second), viewer, "x");
    drive.keep.clear();
    // The photo that is left over belongs to nobody. It goes away a day later.
    await tidyUp();
    expect(drive.items.has(old.driveId)).toBe(true);
    await getDb().update(files).set({ createdAt: sql`now() - interval '25 hours'` });
    await tidyUp();
    expect(drive.items.has(old.driveId)).toBe(false);
    expect((await getDb().select().from(files)).map(({ id }) => id)).toEqual([second]);
  });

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
