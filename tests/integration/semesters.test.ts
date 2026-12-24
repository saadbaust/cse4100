import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { studentSchema } from "@/lib/student-list";
import { encryptSecret } from "@/server/crypto/vault";
import { getDb } from "@/server/db";
import { assets, googleConnections, staff, users } from "@/server/db/schema";
import { findViewer, type Viewer } from "@/server/services/accounts";
import { findImage, saveImage } from "@/server/services/images";
import {
  addImportantDate,
  setLocked,
  createSemester,
  findSemester,
  getPublicSemester,
  listSemesters,
  registrationState,
  type Semester,
  semesterSchema,
  suggestedSettings,
  updateSemester,
} from "@/server/services/semesters";
import { getAppIdentity } from "@/server/services/settings";
import { addPerson, listPeople, removePerson, setTeacher, updateOwnContact, updatePerson } from "@/server/services/staff";
import {
  addStudent,
  compareStudents,
  listWithTeams,
  removeStudent,
  saveStudentList,
  updateStudent,
} from "@/server/services/students";
import { saveLetterTeacher } from "@/server/services/forms";
import { useTestDatabase } from "../support/database";

let database: Awaited<ReturnType<typeof useTestDatabase>>;
let owner: Viewer;

beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(async () => {
  const db = getDb();
  await db.execute(sql`TRUNCATE google_connections, app_settings, assets, users, staff, semesters, students, activity_log CASCADE`);
  const [user] = await db.insert(users).values({ email: "owner@example.test", name: "Invented Owner" }).returning();
  await db.insert(staff).values({ userId: user!.id, isSuperAdmin: true });
  owner = (await findViewer(user!.id))!;
});

const values = (name: string, more: object = {}) =>
  semesterSchema.parse({
    name,
    courseCode: "SECRET 4321",
    registrationOpensAt: "",
    registrationClosesAt: "",
    documentsDueAt: "",
    registrationSwitch: "by-date",
    registrationsPerHour: "30",
    ...more,
  });
const student = (studentId: string, name = "Invented Student", section = "") =>
  studentSchema.parse({ studentId, name, section });

async function teacher(name: string, semesterIds: string[] = []) {
  await addPerson({ name, email: `${name}@example.test`, designation: "", role: "teacher" as const, semesterIds }, owner.userId);
  const person = (await listPeople()).find((row) => row.name === name)!;
  return (await findViewer(person.userId))!;
}

describe("semesters", () => {
  it("shows teachers only their own semesters", async () => {
    const mine = await createSemester(values("Mine"), owner.userId);
    const other = await createSemester(values("Other"), owner.userId);
    const viewer = await teacher("teacher", [mine]);
    expect((await listSemesters(viewer)).map((row) => row.name)).toEqual(["Mine"]);
    expect(await findSemester(viewer, mine)).toMatchObject({ name: "Mine" });
    expect(await findSemester(viewer, other)).toBeNull();
    expect(await findSemester(viewer, "not-an-id")).toBeNull();
    // The short address follows the same rule.
    expect(await findSemester(viewer, "mine")).toMatchObject({ id: mine });
    expect(await findSemester(viewer, "MINE")).toMatchObject({ id: mine });
    expect(await findSemester(viewer, "other")).toBeNull();
    expect(await listSemesters(owner)).toHaveLength(2);
    expect(await listSemesters({ ...viewer, isStaff: false })).toEqual([]);
  });

  it("starts the next semester with the settings of the last one", async () => {
    await createSemester(values("First", { courseCode: "ABC-1", registrationsPerHour: "45" }), owner.userId);
    expect(await suggestedSettings()).toEqual({ courseCode: "ABC-1", registrationsPerHour: 45 });
  });

  it("refuses a repeated name and dates in the wrong order", async () => {
    await createSemester(values("Same"), owner.userId);
    await expect(createSemester(values("Same"), owner.userId)).rejects.toThrow("already has this name");
    expect(() =>
      values("X1", { registrationOpensAt: "2027-01-10T10:00", registrationClosesAt: "2027-01-09T10:00" }),
    ).toThrow("close after it opens");
  });

  it("makes everything in an locked semester read-only", async () => {
    const id = await createSemester(values("Old"), owner.userId);
    await addStudent(id, student("1001"), owner.userId);
    const [saved] = await listWithTeams(id, {});
    await setLocked(id, true, owner.userId);
    const refused = "is locked";
    await expect(updateSemester(id, values("New name"), owner.userId)).rejects.toThrow(refused);
    await expect(addStudent(id, student("1002"), owner.userId)).rejects.toThrow(refused);
    await expect(updateStudent(id, saved!.id, student("1001", "Changed"), owner.userId)).rejects.toThrow(refused);
    await expect(removeStudent(id, saved!.id, owner.userId)).rejects.toThrow(refused);
    await expect(saveStudentList(id, [student("1003")], owner.userId)).rejects.toThrow(refused);
    await expect(addImportantDate(id, { label: "Day", at: new Date() }, owner.userId)).rejects.toThrow(refused);
    expect(await listWithTeams(id, { search: "1001" })).toHaveLength(1);
  });

  it("never gives two semesters the same address, also at the same moment", async () => {
    const results = await Promise.allSettled(["Winter 2027", "winter-2027", "WINTER  2027"].map((name) => createSemester(values(name), owner.userId)));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const other = await createSemester(values("Summer 2027"), owner.userId);
    await expect(updateSemester(other, values("Winter: 2027"), owner.userId)).rejects.toThrow("nearly the same");
    await updateSemester(other, values("Summer-2027"), owner.userId);
    // Names in Bangla have no short address, so they can't get in each other's way.
    await createSemester(values("শীত"), owner.userId);
    await createSemester(values("গ্রীষ্ম"), owner.userId);
  });

  it("saves changes that arrive at the same moment one after the other", async () => {
    const id = await createSemester(values("S1"), owner.userId);
    const results = await Promise.allSettled([
      ...Array.from({ length: 5 }, (_, i) => updateSemester(id, values(`S1 ${i}`), owner.userId)),
      ...Array.from({ length: 5 }, () => saveLetterTeacher(id, owner.userId, owner.userId)),
    ]);
    expect(results.filter(({ status }) => status === "rejected")).toEqual([]);
  });

  it("opens and closes registration by date, with a manual switch", () => {
    const at = (text: string) => new Date(`${text}:00+06:00`);
    const base = {
      ...values("S1", { registrationOpensAt: "2027-01-10T09:00", registrationClosesAt: "2027-01-20T17:00" }),
      archivedAt: null,
    } as unknown as Semester;
    const open = (semester: Semester, time: string) => registrationState(semester, true, at(time)).open;
    expect(registrationState(base, false, at("2027-01-12T10:00"))).toMatchObject({ open: false });
    expect(open(base, "2027-01-10T08:59")).toBe(false);
    expect(open(base, "2027-01-10T09:00")).toBe(true);
    expect(open(base, "2027-01-20T16:59")).toBe(true);
    expect(open(base, "2027-01-20T17:00")).toBe(false);
    expect(open({ ...base, registrationSwitch: "open" }, "2027-03-01T10:00")).toBe(true);
    expect(open({ ...base, registrationSwitch: "closed" }, "2027-01-12T10:00")).toBe(false);
    expect(open({ ...base, registrationSwitch: "open", archivedAt: new Date() }, "2027-01-12T10:00")).toBe(false);
    expect(open({ ...base, registrationOpensAt: null }, "2027-01-12T10:00")).toBe(false);
  });
});

describe("home page", () => {
  it("shows contacts and dates, but never the course code or a hidden phone number", async () => {
    const id = await createSemester(values("Public", { documentsDueAt: "2027-03-01T17:00" }), owner.userId);
    const viewer = await teacher("teacher", [id]);
    const contact = { name: "Shown Name", designation: "Lecturer", phone: "+880 1000 000000", showPhone: false };
    await updateOwnContact(viewer.userId, contact);
    await addImportantDate(id, { label: "Presentation", at: new Date("2027-02-01T04:00:00Z") }, owner.userId);

    const hidden = await getPublicSemester();
    expect(JSON.stringify(hidden)).not.toMatch(/SECRET|4321|1000 000000/);
    expect(hidden!.dates.map((date) => date.label)).toEqual(["Presentation", "Documents due"]);
    expect(hidden!.teachers).toEqual([
      { name: "Shown Name", designation: "Lecturer", email: "teacher@example.test", phone: null },
    ]);
    await updateOwnContact(viewer.userId, { ...contact, showPhone: true });
    expect((await getPublicSemester())!.teachers[0]!.phone).toBe("+880 1000 000000");
  });

  it("keeps showing the open semester while the next one is prepared", async () => {
    await createSemester(values("Running", { registrationSwitch: "open" }), owner.userId);
    await createSemester(values("Next"), owner.userId);
    await getDb().insert(googleConnections).values({
      purpose: "drive",
      accountId: "invented",
      email: "drive@example.test",
      encryptedToken: encryptSecret("invented", "google-drive-token"),
    });
    expect((await getPublicSemester())!.name).toBe("Running");
  });
});

describe("people", () => {
  it("never loses the last super admin, even when two remove each other at the same moment", async () => {
    await expect(removePerson(owner.userId, owner.userId)).rejects.toThrow("last super admin");
    const demoted = { name: "Owner", designation: "", role: "teacher" as const, semesterIds: [] };
    await expect(updatePerson(owner.userId, demoted, owner.userId)).rejects.toThrow("last super admin");

    const second = { name: "second", email: "second@example.test", designation: "", role: "super-admin" as const, semesterIds: [] };
    await addPerson(second, owner.userId);
    const other = (await listPeople()).find((row) => row.name === "second")!;
    const results = await Promise.allSettled([
      removePerson(owner.userId, other.userId),
      removePerson(other.userId, owner.userId),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await listPeople()).toHaveLength(1);
  });

  it("lets admins manage everyone except super admins", async () => {
    await addPerson({ name: "admin", email: "admin@example.test", designation: "", role: "admin", semesterIds: [] }, owner.userId);
    const id = (await listPeople()).find((row) => row.name === "admin")!.userId;
    const admin = (await findViewer(id))!;
    expect(admin).toMatchObject({ isAdmin: true, isSuperAdmin: false });
    await createSemester(values("S1"), owner.userId);
    expect(await listSemesters(admin)).toHaveLength(1);

    const add = (name: string, role: "teacher" | "admin" | "super-admin", actor: string) =>
      addPerson({ name, email: `${name}@example.test`, designation: "", role, semesterIds: [] }, actor);
    await add("second", "admin", admin.userId);
    await expect(add("third", "super-admin", admin.userId)).rejects.toThrow("Only a super admin");
    await expect(updatePerson(admin.userId, { name: "admin", designation: "", role: "super-admin", semesterIds: [] }, admin.userId)).rejects.toThrow("Only a super admin");
    await expect(updatePerson(owner.userId, { name: "x", designation: "", role: "teacher", semesterIds: [] }, admin.userId)).rejects.toThrow("Only a super admin");
    await expect(removePerson(owner.userId, admin.userId)).rejects.toThrow("Only a super admin");
    const helper = await teacher("helper");
    await expect(add("fourth", "teacher", helper.userId)).rejects.toThrow("not an admin");
    await expect(removePerson(admin.userId, helper.userId)).rejects.toThrow("not an admin");
  });

  it("lets only admins assign teachers", async () => {
    const [first, second] = [await teacher("first"), await teacher("second")];
    const id = await createSemester(values("Mine"), owner.userId);
    await expect(setTeacher(id, second.userId, true, first.userId)).rejects.toThrow("not an admin");
    await setTeacher(id, second.userId, true, owner.userId);
    expect(await findSemester(second, id)).not.toBeNull();
    expect(await findSemester(first, id)).toBeNull();
    await setTeacher(id, second.userId, false, owner.userId);
    expect(await findSemester(second, id)).toBeNull();
  });

  it("removes a teacher's rights at once", async () => {
    const id = await createSemester(values("S1"), owner.userId);
    const viewer = await teacher("teacher", [id]);
    await removePerson(viewer.userId, owner.userId);
    expect(await findViewer(viewer.userId)).toMatchObject({ isStaff: false, isAdmin: false, isSuperAdmin: false });
    expect(await findSemester(viewer, id)).toBeNull();
  });

  it("refuses to add the same person twice", async () => {
    await teacher("teacher");
    await expect(teacher("teacher")).rejects.toThrow("already in the list");
  });
});

describe("students", () => {
  it("compares and saves an upload without removing anyone", async () => {
    const id = await createSemester(values("S1"), owner.userId);
    await saveStudentList(id, [student("1001", "A", "X"), student("1002", "B"), student("1003", "C")], owner.userId);
    const upload = [student("1001", "A"), student("1002", "B new"), student("1004", "রহিম O'Brien")];
    expect(await compareStudents(id, upload)).toEqual({
      added: [{ studentId: expect.any(String), name: expect.any(String) }],
      unchanged: 1,
      changed: [{ studentId: "1002", before: "B", after: "B new" }],
    });
    await saveStudentList(id, upload, owner.userId);
    expect((await listWithTeams(id, {})).map((row) => [row.studentId, row.name, row.section])).toEqual([
      ["1001", "A", "X"],
      ["1002", "B new", null],
      ["1003", "C", null],
      ["1004", "রহিম O'Brien", null],
    ]);
  });

  it("allows the same student in two semesters, but only once in each", async () => {
    const [first, second] = [await createSemester(values("S1"), owner.userId), await createSemester(values("S2"), owner.userId)];
    await addStudent(first, student("1001"), owner.userId);
    await addStudent(second, student("1001"), owner.userId);
    await expect(addStudent(first, student("1001"), owner.userId)).rejects.toThrow("already in the list");
  });

  it("can't change a student through another semester's address", async () => {
    const [first, second] = [await createSemester(values("S1"), owner.userId), await createSemester(values("S2"), owner.userId)];
    await addStudent(first, student("1001"), owner.userId);
    const [saved] = await listWithTeams(first, {});
    await removeStudent(second, saved!.id, owner.userId);
    await expect(updateStudent(second, saved!.id, student("9999"), owner.userId)).rejects.toThrow("already removed");
    expect(await listWithTeams(first, {})).toHaveLength(1);
  });

  it("searches for special characters as plain text", async () => {
    const id = await createSemester(values("S1"), owner.userId);
    await saveStudentList(id, [student("1001", "Hundred% Sure"), student("1002", "Someone")], owner.userId);
    expect(await listWithTeams(id, { search: "%" })).toHaveLength(1);
    expect(await listWithTeams(id, { search: "SOME" })).toHaveLength(1);
    expect(await listWithTeams(id, { search: "' OR 1=1 --" })).toEqual([]);
  });
});

describe("logo and banner", () => {
  const picture = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "#0a7a3b" } }).withMetadata({ orientation: 1 }).png().toBuffer();

  it("shrinks a large picture, keeps its shape and replaces the old one", async () => {
    await saveImage("banner", await picture(400, 100), owner.userId);
    await saveImage("banner", await picture(3200, 800), owner.userId);
    const { banner } = await getAppIdentity();
    expect(banner).toMatchObject({ width: 1600, height: 400 });
    expect(await getDb().select({ id: assets.id }).from(assets)).toHaveLength(1);
    const saved = await findImage(banner.url.split("/").pop()!);
    expect((await sharp(saved!.data).metadata()).format).toBe("webp");
  });

  it("refuses files that are not pictures", async () => {
    for (const bytes of ["MZ program", "<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>", ""]) {
      await expect(saveImage("logo", Buffer.from(bytes), owner.userId)).rejects.toThrow("not a picture");
    }
    expect(await getDb().select().from(assets).where(eq(assets.width, 1))).toEqual([]);
  });
});
