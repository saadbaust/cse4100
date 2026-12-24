import { count, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { placementSchema } from "@/lib/registration";
import { getDb } from "@/server/db";
import { activityLog, changeRequests, companies, files, semesters, studentLocks, students, teamNotes, teamPlacements, teams, users } from "@/server/db/schema";
import { findViewer, recordSignIn, type Viewer } from "@/server/services/accounts";
import { approveRequest, askForCompany, askForMembers, listRequests, refuseRequest } from "@/server/services/change-requests";
import { findOwnTeam, getRegistration, listMembers, registerTeam, searchStudents } from "@/server/services/registration";
import { saveEmailText } from "@/server/services/company-email";
import { saveLetterTeacher } from "@/server/services/forms";
import { addImportantDate, deleteSemester, resumeRegistration, semesterSchema, setLocked, updateSemester } from "@/server/services/semesters";
import { setStep } from "@/server/services/steps";
import { addStudent, listWithTeams, removeStudent, saveStudentList, updateStudent } from "@/server/services/students";
import {
  addNote, approveTeam, changeGroupNumber, changeLeader, deleteTeam, editPlacement, listGroups, moveStudent, countAssigned, fileTeam, findTeam, listTeams, rejectTeams, setBlocked, undoApproval, undoRejection, verifyCompany,
} from "@/server/services/teams";
import { useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import "../support/fake-google";
import { form, leader, people, person, photo, prepareSemester, quickPhoto, semester } from "../support/registration";

let database: Awaited<ReturnType<typeof useTestDatabase>>;
let admin: Viewer;
beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await prepareSemester();
  admin = await person("owner", "super");
});

async function register(name: string, own: number, members: number[] = [], change: object = {}) {
  const viewer = await leader(name);
  await registerTeam(form(await quickPhoto(viewer), own, members, change), viewer, "192.0.2.1");
  const { team } = (await findOwnTeam(viewer.userId))!;
  return { viewer, id: team.id, submittedAt: team.submittedAt.toISOString() };
}
type Registered = Awaited<ReturnType<typeof register>>;
const approve = ({ id, submittedAt }: Registered, companyVerified?: "on") =>
  approveTeam(semester.id, id, { idCard: "on", noObjection: "on", companyVerified, submittedAt }, admin);
const reject = (ids: string[], reason = "Wrong dates") => rejectTeams(semester.id, { ids, reason }, admin);
const read = async (id: string) => (await getDb().select().from(teams).where(eq(teams.id, id)))[0]!;
const locks = async () => (await getDb().select({ n: count() }).from(studentLocks))[0]!.n;
const listCompanies = () => getDb().select().from(companies);
const newPlacement = (name = "Second Company") =>
  placementSchema.parse({
    company: { kind: "new", name, website: "", address: "Road 2" }, contactName: "C", contactDesignation: "D",
    contactEmail: "c@example.test", contactPhone: "01000000002", typeOfWork: "W", startsOn: "2031-02-01", endsOn: "2031-02-28",
  });

describe("approval", () => {
  it("gives the next number, locks the students and files the ID card", async () => {
    const viewer = await leader("a");
    await registerTeam(form(await photo(viewer), 0, [1]), viewer, "x");
    const { team } = (await findOwnTeam(viewer.userId))!;
    await approve({ viewer, id: team.id, submittedAt: team.submittedAt.toISOString() }, "on");
    expect(await read(team.id)).toMatchObject({ status: "approved", groupNumber: 1, filedAt: expect.any(Date) });
    expect(await countAssigned(semester.id)).toEqual({ assigned: 2, pending: 0, without: 28 });

    const items = [...drive.items.values()];
    const folder = items.find(({ name }) => name === "Group 01 - Invented Company")!;
    const inside = items.filter(({ parents }) => parents[0] === folder.id);
    expect(inside.map(({ name }) => name).sort()).toEqual(["Documents", "ID Card", "Photos"]);
    const card = items.find(({ name }) => name === "990001_O'Invented রহিম_IDCard.png")!;
    expect(card.parents).toEqual([inside.find(({ name }) => name === "ID Card")!.id]);
    expect(await listCompanies()).toMatchObject([{ name: "Invented Company" }]);
  });

  it("lets only one of two teams that share a student win, at the same moment", async () => {
    const [a, b] = [await register("a", 0, [5]), await register("b", 1, [5])];
    expect((await findTeam(semester.id, a.id))!.conflicts).toMatchObject([{ id: b.id, phone: "01000000000", students: ["990006 Invented Student 6"] }]);
    expect((await listTeams(semester.id)).map(({ hasConflict }) => hasConflict)).toEqual([true, true]);
    const results = await Promise.allSettled([approve(a), approve(b)]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const lost = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(String(lost.reason)).toContain("Already in an approved team: 990006");
    expect((await Promise.all([a, b].map(({ id }) => read(id)))).map(({ status }) => status).sort()).toEqual(["approved", "pending"]);
    expect(await locks()).toBe(2);
  });

  it("numbers teams without gaps or repeats, also at the same moment", async () => {
    const list = [];
    for (let i = 0; i < 5; i++) list.push(await register(`l${i}`, i));
    await Promise.all(list.map((team) => approve(team)));
    expect((await listTeams(semester.id)).map(({ groupNumber }) => groupNumber)).toEqual([1, 2, 3, 4, 5]);
  });

  it("does one thing only after a double click", async () => {
    const team = await register("a", 0);
    const results = await Promise.allSettled([approve(team), approve(team), approve(team)]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(await getDb().select().from(activityLog).where(eq(activityLog.action, "Approved a team"))).toHaveLength(1);
  });

  it("refuses to approve a form that was corrected after the admin opened it", async () => {
    const team = await register("a", 0);
    await reject([team.id]);
    await registerTeam(form(await quickPhoto(team.viewer), 3), team.viewer, "x");
    await expect(approve(team)).rejects.toThrow("has changed in the meantime");
  });

  it("stays approved when Drive fails, and the folder can be made later", async () => {
    const team = await register("a", 0);
    drive.failures.push(...Array.from({ length: 30 }, () => ({ status: 503, reason: "backendError" })));
    await approve(team);
    expect(await read(team.id)).toMatchObject({ status: "approved", filedAt: null });
    drive.failures.length = 0;
    await fileTeam(semester.id, team.id);
    await fileTeam(semester.id, team.id);
    expect((await read(team.id)).filedAt).not.toBeNull();
    expect([...drive.items.values()].filter(({ name }) => name.startsWith("Group 01"))).toHaveLength(1);
  });

  it("uses one saved company for the same name in other capitals", async () => {
    await approve(await register("a", 0), "on");
    const second = await register("b", 1, [], { company: { kind: "new", name: "INVENTED company", website: "", address: "Other" } });
    expect((await findTeam(semester.id, second.id))!.knownCompany).not.toBeNull();
    await approve(second);
    expect(await listCompanies()).toHaveLength(1);
    await verifyCompany(semester.id, second.id, admin);
    await verifyCompany(semester.id, second.id, admin);
    expect(await listCompanies()).toHaveLength(1);
    expect(new Set((await getDb().select().from(teamPlacements)).map(({ companyId }) => companyId)).size).toBe(1);
  });
});

describe("rejection and undo", () => {
  it("deletes the photo, shows the reason and accepts a correction after registration has closed", async () => {
    const viewer = await leader("a");
    await registerTeam(form(await photo(viewer), 0, [1]), viewer, "x");
    const { team } = (await findOwnTeam(viewer.userId))!;
    await reject([team.id], "The photo is not clear");
    expect(await getDb().select().from(files)).toEqual([]);
    expect([...drive.items.values()].some(({ name }) => name.startsWith("ID card"))).toBe(false);
    await getDb().update(semesters).set({ registrationSwitch: "closed" });
    expect(await getRegistration(viewer.userId)).toMatchObject({ step: "form", previous: { team: { rejectionReason: "The photo is not clear" } } });
    expect(await searchStudents("99000", viewer.userId)).not.toEqual([]);

    await registerTeam(form(await photo(viewer), 0, [2, 3]), viewer, "x");
    expect(await read(team.id)).toMatchObject({ status: "pending", rejectionReason: null });
    expect((await listMembers(team.id)).map(({ studentId }) => studentId)).toEqual(["990001", "990003", "990004"]);
    expect(await getDb().select().from(teamPlacements)).toHaveLength(1);
    await expect(registerTeam(form(await quickPhoto(viewer), 0), viewer, "x")).rejects.toThrow("already registered");
  });

  it("rejects several teams at once, but never an approved one", async () => {
    const [a, b, c] = [await register("a", 0), await register("b", 1), await register("c", 2)];
    await approve(a);
    await reject([a.id, b.id, c.id]);
    expect((await Promise.all([a, b, c].map(({ id }) => read(id)))).map(({ status }) => status)).toEqual(["approved", "rejected", "rejected"]);
    await expect(reject([a.id])).rejects.toThrow("not waiting");
  });

  it("rejects also when Drive fails, and nobody can open the photo any more", async () => {
    const team = await register("a", 0);
    drive.revoked = true;
    await reject([team.id]);
    expect((await read(team.id)).status).toBe("rejected");
    expect(await getDb().select().from(files).where(isNull(files.checkedAt))).toHaveLength(1);
  });

  it("frees the students after an undo, and the team keeps its number", async () => {
    const [a, b] = [await register("a", 0, [5]), await register("b", 1, [5])];
    await approve(a);
    await undoApproval(semester.id, a.id, false, admin);
    expect(await locks()).toBe(0);
    await approve(b);
    expect((await read(b.id)).groupNumber).toBe(2);
    await undoApproval(semester.id, b.id, false, admin);
    await approve(a);
    expect(await read(a.id)).toMatchObject({ status: "approved", groupNumber: 1 });
    await undoApproval(semester.id, a.id, false, admin);
    await expect(undoApproval(semester.id, a.id, false, admin)).rejects.toThrow("not approved");
  });

  it("approves a rejected team without a new form, but only the one that the teacher sees", async () => {
    const a = await register("a", 0, [1]);
    const anyway = async (team: Registered, seen?: string) =>
      approveTeam(semester.id, team.id, { knowsTeam: "on", noObjection: "on", submittedAt: team.submittedAt, rejectedAt: seen ?? (await read(team.id)).decidedAt!.toISOString() }, admin);
    await reject([a.id], "By mistake");
    await expect(approve(a)).rejects.toThrow("has changed in the meantime");
    const old = (await read(a.id)).decidedAt!.toISOString();
    const results = await Promise.allSettled([anyway(a, old), anyway(a, old)]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(await read(a.id)).toMatchObject({ status: "approved", groupNumber: 1, rejectionReason: null, filedAt: expect.any(Date) });
    expect(await locks()).toBe(2);
    expect(await getRegistration(a.viewer.userId)).toMatchObject({ step: "approved" });
    expect((await findTeam(semester.id, a.id))!.history.map(({ action }) => action)).toContain("Approved a rejected team");

    // The leader sent a corrected form while the teacher still looked at the rejected one.
    const b = await register("b", 2);
    await reject([b.id]);
    const seen = (await read(b.id)).decidedAt!.toISOString();
    await registerTeam(form(await quickPhoto(b.viewer), 3), b.viewer, "x");
    await expect(anyway(b, seen)).rejects.toThrow("has changed in the meantime");

    // A student who went to another approved team is not taken away from it.
    const [c, d] = [await register("c", 4, [6]), await register("d", 5, [6])];
    await reject([c.id]);
    await approve(d);
    await expect(anyway(c)).rejects.toThrow("Already in an approved team: 990007");

    const blocked = await register("e", 8);
    await setBlocked(semester.id, blocked.id, true, admin);
    await expect(anyway(blocked)).rejects.toThrow("Unblock it first");
    await setBlocked(semester.id, blocked.id, false, admin);
    await anyway(blocked);
    expect((await read(blocked.id)).status).toBe("approved");
  });

  it("changes a rejected team back to pending, with everything that was sent", async () => {
    const team = await register("a", 0, [1]);
    const back = () => undoRejection(semester.id, team.id, admin);
    await expect(back()).rejects.toThrow("not rejected any more");
    await reject([team.id], "By mistake");
    await back();
    expect(await read(team.id)).toMatchObject({ status: "pending", rejectionReason: null, decidedAt: null });
    expect(await listMembers(team.id)).toHaveLength(2);
    expect(await countAssigned(semester.id)).toEqual({ assigned: 0, pending: 2, without: 28 });
    expect((await getRegistration(team.viewer.userId)).step).toBe("pending");
    await expect(back()).rejects.toThrow("not rejected any more");
    await approve(team);
    expect(await read(team.id)).toMatchObject({ status: "approved", groupNumber: 1 });

    const blocked = await register("b", 3);
    await setBlocked(semester.id, blocked.id, true, admin);
    await expect(undoRejection(semester.id, blocked.id, admin)).rejects.toThrow("Unblock it first");
  });

  it("blocks a Google account at once and rejects its waiting team, but never blocks a teacher", async () => {
    const team = await register("a", 0);
    await setBlocked(semester.id, team.id, true, admin);
    expect(await findViewer(team.viewer.userId)).toBeNull();
    expect((await read(team.id)).status).toBe("rejected");
    await setBlocked(semester.id, team.id, false, admin);
    expect(await findViewer(team.viewer.userId)).not.toBeNull();
    const own = await register("b", 1);
    await changeLeader(semester.id, own.id, { leaderId: people[1]!.id, phone: "01000000000", email: admin.email }, admin);
    await expect(setBlocked(semester.id, own.id, true, admin)).rejects.toThrow("belongs to a teacher");
  });
});

describe("leader and login email", () => {
  it("moves the team to the new account at once", async () => {
    const team = await register("a", 0, [1]);
    await approve(team);
    const values = { leaderId: people[1]!.id, phone: "01000000009", email: "new.leader@example.test" };
    await changeLeader(semester.id, team.id, values, admin);
    expect(await findOwnTeam(team.viewer.userId)).toBeNull();
    const signedIn = await recordSignIn({ googleId: "g-new", email: "New.Leader@example.test", name: "New" }, undefined);
    expect(signedIn.ok && (await findOwnTeam(signedIn.userId))?.team).toMatchObject({ id: team.id, leaderStudentId: people[1]!.id });
    await expect(changeLeader(semester.id, team.id, { ...values, leaderId: people[9]!.id }, admin)).rejects.toThrow("must be a member");
    const other = await register("b", 5);
    await expect(changeLeader(semester.id, other.id, { ...values, leaderId: people[5]!.id }, admin)).rejects.toThrow("already leads another team");
  });
});

describe("change requests", () => {
  it("adds and removes members only after approval", async () => {
    const team = await register("a", 0, [1]);
    await expect(askForMembers({ add: [people[2]!.id], remove: [] }, team.viewer.userId)).rejects.toThrow("after your team is approved");
    await approve(team);
    await askForMembers({ add: [people[2]!.id], remove: [people[1]!.id] }, team.viewer.userId);
    const [request] = await listRequests(team.id);
    expect(request).toMatchObject({ status: "open", add: ["990003 Invented Student 3"], remove: ["990002 Invented Student 2"] });
    expect(await listMembers(team.id)).toMatchObject([{ studentId: "990001" }, { studentId: "990002" }]);

    const results = await Promise.allSettled([1, 2].map(() => approveRequest(semester.id, team.id, request!.id, false, admin.userId)));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(await listMembers(team.id)).toMatchObject([{ studentId: "990001" }, { studentId: "990003" }]);
    const found = await searchStudents("99000", (await leader("z")).userId);
    expect(found.filter(({ assigned }) => assigned).map(({ studentId }) => studentId)).toEqual(["990001", "990003"]);
  });

  it("does not take a student from another approved team, and keeps the request open", async () => {
    const [a, b] = [await register("a", 0), await register("b", 1)];
    await approve(a);
    await askForMembers({ add: [people[1]!.id], remove: [] }, a.viewer.userId);
    await approve(b);
    const [request] = await listRequests(a.id);
    await expect(approveRequest(semester.id, a.id, request!.id, false, admin.userId)).rejects.toThrow("990002");
    expect(await listRequests(a.id)).toMatchObject([{ status: "open" }]);
    await expect(askForMembers({ add: [people[1]!.id], remove: [] }, a.viewer.userId)).rejects.toThrow("Already in an approved team");
    await expect(askForMembers({ add: [], remove: [people[0]!.id] }, a.viewer.userId)).rejects.toThrow("can't be removed");
    await expect(askForMembers({ add: [], remove: [people[7]!.id] }, a.viewer.userId)).rejects.toThrow("has changed");
  });

  it("changes the company, keeps the old one as history and renames the folder", async () => {
    const team = await register("a", 0);
    await approve(team, "on");
    await askForCompany(newPlacement("First Try"), team.viewer.userId);
    const [old] = await listRequests(team.id);
    await askForCompany(newPlacement(), team.viewer.userId);
    await expect(approveRequest(semester.id, team.id, old!.id, false, admin.userId)).rejects.toThrow("replaced by a newer one");
    const [request] = await listRequests(team.id);
    await approveRequest(semester.id, team.id, request!.id, false, admin.userId);
    const placements = await getDb().select().from(teamPlacements).orderBy(teamPlacements.createdAt);
    expect(placements).toMatchObject([
      { companyName: "Invented Company", isActive: false },
      { companyName: "Second Company", isActive: true, verifiedAt: null },
    ]);
    expect([...drive.items.values()].map(({ name }) => name).filter((name) => name.startsWith("Group"))).toEqual(["Group 01 - Second Company"]);
    expect((await listCompanies()).map(({ name }) => name)).toEqual(["Invented Company"]);
  });

  it("gives the leader the answer when a request is refused", async () => {
    const team = await register("a", 0);
    await approve(team);
    await askForMembers({ add: [people[2]!.id], remove: [] }, team.viewer.userId);
    const [request] = await listRequests(team.id);
    await refuseRequest(semester.id, team.id, request!.id, "The team is full", admin.userId);
    expect(await listRequests(team.id)).toMatchObject([{ status: "refused", answer: "The team is full" }]);
    expect(await listMembers(team.id)).toHaveLength(1);
  });
});

describe("access", () => {
  it("never reaches a team through another semester", async () => {
    const team = await register("a", 0);
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    expect(await findTeam(other!.id, team.id)).toBeNull();
    expect(await findTeam(semester.id, "not-an-id")).toBeNull();
    const wrong = other!.id;
    const values = { idCard: "on", noObjection: "on", submittedAt: team.submittedAt } as const;
    await expect(approveTeam(wrong, team.id, values, admin)).rejects.toThrow("does not exist");
    await expect(rejectTeams(wrong, { ids: [team.id], reason: "x" }, admin)).rejects.toThrow("not waiting");
    await expect(setBlocked(wrong, team.id, true, admin)).rejects.toThrow("does not exist");
    await expect(addNote(wrong, team.id, "x", admin)).rejects.toThrow("does not exist");
    await expect(changeLeader(wrong, team.id, { leaderId: people[0]!.id, phone: "01000000000", email: "x@example.test" }, admin)).rejects.toThrow("does not exist");
    await approve(team);
    await askForMembers({ add: [people[2]!.id], remove: [] }, team.viewer.userId);
    const [request] = await listRequests(team.id);
    await expect(approveRequest(wrong, team.id, request!.id, false, admin.userId)).rejects.toThrow("does not exist");
    await expect(undoApproval(wrong, team.id, false, admin)).rejects.toThrow("does not exist");
    await expect(fileTeam(wrong, team.id)).rejects.toThrow("does not exist");
  });

  it("refuses every kind of change in a locked semester, also from a super admin", async () => {
    const [a, b] = [await register("a", 0, [1]), await register("b", 2)];
    await approve(a);
    await setLocked(semester.id, true, admin.userId);
    const all = async () => JSON.stringify(await Promise.all([teams, teamPlacements, studentLocks, students, semesters, changeRequests, teamNotes].map((table) => getDb().select().from(table))));
    const before = await all();
    const id = semester.id;
    const settings = semesterSchema.parse({ name: "Changed", courseCode: "NEW 1", registrationOpensAt: "", registrationClosesAt: "", documentsDueAt: "", registrationSwitch: "open", registrationsPerHour: 5 });
    const student = { studentId: "990999", name: "Late", section: null };
    const changes: Record<string, () => Promise<unknown>> = {
      approve: () => approve(b), reject: () => reject([b.id]), undo: () => undoApproval(id, a.id, false, admin), pending: () => undoRejection(id, b.id, admin), verify: () => verifyCompany(id, a.id, admin),
      step: () => setStep(id, a.id, "emailed", true, admin.userId), leader: () => changeLeader(id, a.id, { leaderId: people[1]!.id, phone: "01000000000", email: "x@example.test" }, admin),
      note: () => addNote(id, a.id, "note", admin), company: () => editPlacement(id, a.id, newPlacement(), admin), number: () => changeGroupNumber(id, a.id, 9, admin),
      move: () => moveStudent(id, people[1]!.id, null, admin), newGroup: () => moveStudent(id, people[9]!.id, "new", admin), deleteGroup: () => deleteTeam(id, a.id, admin),
      block: () => setBlocked(id, b.id, true, admin), folder: () => fileTeam(id, a.id), addStudent: () => addStudent(id, student, admin.userId),
      changeStudent: () => updateStudent(id, people[9]!.id, student, admin.userId), removeStudent: () => removeStudent(id, people[9]!.id, admin.userId),
      list: () => saveStudentList(id, [student], admin.userId), settings: () => updateSemester(id, settings, admin.userId), signer: () => saveLetterTeacher(id, null, admin.userId),
      email: () => saveEmailText(id, null, admin.userId), date: () => addImportantDate(id, { label: "Day", at: new Date() }, admin.userId), resume: () => resumeRegistration(id, admin.userId),
    };
    for (const [name, change] of Object.entries(changes)) await expect(change(), name).rejects.toThrow("locked");
    expect(await all()).toBe(before);
  });

  it("changes nothing in an archived semester", async () => {
    const [a, b] = [await register("a", 0), await register("b", 1)];
    await approve(a);
    await setLocked(semester.id, true, admin.userId);
    await expect(approve(b)).rejects.toThrow("locked");
    await expect(reject([b.id])).rejects.toThrow("locked");
    await expect(undoApproval(semester.id, a.id, false, admin)).rejects.toThrow("locked");
    await expect(askForMembers({ add: [people[2]!.id], remove: [] }, a.viewer.userId)).rejects.toThrow("after your team is approved");
  });

  it("keeps notes, phone numbers and reasons out of the activity log", async () => {
    const team = await register("a", 0);
    await addNote(semester.id, team.id, "Private remark", admin);
    await reject([team.id], "Secret reason");
    expect(JSON.stringify(await getDb().select().from(activityLog))).not.toMatch(/Private remark|Secret reason|0100000000|192\.0\.2/);
    expect(JSON.stringify(await getRegistration(team.viewer.userId))).not.toContain("Private remark");
  });
});

it("finds teams by ID, name, company and group", async () => {
  const [a, b] = [await register("a", 0, [4]), await register("b", 1, [], { company: { kind: "new", name: "Blue Labs", website: "", address: "R" } })];
  await approve(b);
  const find = async (text: string, filter: Parameters<typeof listTeams>[1] = "all") => (await listTeams(semester.id, filter, text)).map(({ id }) => id);
  expect(await find("")).toEqual([a.id, b.id]);
  expect(await find("990005")).toEqual([a.id]);
  expect(await find("রহিম")).toEqual([a.id]);
  expect(await find("blue")).toEqual([b.id]);
  expect(await find("Group 01")).toEqual([b.id]);
  expect(await find("%")).toEqual([]);
  expect(await find("", "approved")).toEqual([b.id]);
  await askForMembers({ add: [people[9]!.id], remove: [] }, b.viewer.userId);
  expect(await find("", "requests")).toEqual([b.id]);
  expect(await getDb().select().from(companies)).toEqual([]);
  expect(await getDb().select().from(changeRequests)).toHaveLength(1);
  expect((await getDb().select().from(users)).length).toBeGreaterThan(2);
});

describe("changes by a teacher", () => {
  it("makes a new group from the student list, which gets its company and account later", async () => {
    const a = await register("a", 0, [1]);
    await approve(a);
    await Promise.all([moveStudent(semester.id, people[1]!.id, "new", admin), moveStudent(semester.id, people[4]!.id, "new", admin)]);
    const groups = await listGroups(semester.id);
    expect(groups.map(({ groupNumber }) => groupNumber)).toEqual([1, 2, 3]);
    expect(await listMembers(a.id)).toHaveLength(1);
    const rows = await listWithTeams(semester.id, { show: "in-team" });
    const mine = rows.find(({ studentId }) => studentId === "990002")!.team!;
    expect(mine).toMatchObject({ status: "approved", isLeader: true, companyName: "" });
    expect(await findTeam(semester.id, mine.id)).toMatchObject({ login: null, team: { filedAt: expect.any(Date) } });
    await moveStudent(semester.id, people[5]!.id, mine.id, admin);

    await expect(setStep(semester.id, mine.id, "emailed", true, admin.userId)).rejects.toThrow("Enter the company");
    await expect(verifyCompany(semester.id, mine.id, admin)).rejects.toThrow("Enter the company");
    await expect(setBlocked(semester.id, mine.id, true, admin)).rejects.toThrow("no Google account");
    await editPlacement(semester.id, mine.id, newPlacement("Late Company"), admin);
    expect(await getDb().select().from(teamPlacements).where(eq(teamPlacements.teamId, mine.id))).toMatchObject([{ companyName: "Late Company" }]);
    const number = (await read(mine.id)).groupNumber;
    expect([...drive.items.values()].some(({ name }) => name === `Group 0${number} - Late Company`)).toBe(true);
    await setStep(semester.id, mine.id, "emailed", true, admin.userId);

    await changeLeader(semester.id, mine.id, { leaderId: people[1]!.id, phone: "01000000000", email: "late@example.test" }, admin);
    const signedIn = await recordSignIn({ googleId: "g-late", email: "late@example.test", name: "Late" }, undefined);
    expect(signedIn.ok && (await findOwnTeam(signedIn.userId))?.team.id).toBe(mine.id);
  });

  it("leaves no empty company behind when the leader enters the first one", async () => {
    await moveStudent(semester.id, people[1]!.id, "new", admin);
    const [group] = await listGroups(semester.id);
    await changeLeader(semester.id, group!.id, { leaderId: people[1]!.id, phone: "01000000000", email: "late@example.test" }, admin);
    const { leaderUserId } = await read(group!.id);
    await askForCompany(newPlacement("First Company"), leaderUserId!);
    const [request] = await listRequests(group!.id);
    await approveRequest(semester.id, group!.id, request!.id, false, admin.userId);
    expect(await getDb().select().from(teamPlacements)).toMatchObject([{ companyName: "First Company", isActive: true }]);
  });

  it("keeps the steps after a correction, and starts again with another company", async () => {
    const team = await register("a", 0);
    await approve(team, "on");
    await setStep(semester.id, team.id, "emailed", true, admin.userId);
    await editPlacement(semester.id, team.id, newPlacement("INVENTED company"), admin);
    const active = async () => (await findTeam(semester.id, team.id))!.placement;
    expect(await active()).toMatchObject({ address: "Road 2", emailedAt: expect.any(Date), verifiedAt: expect.any(Date) });
    await editPlacement(semester.id, team.id, newPlacement("Another Company"), admin);
    expect(await active()).toMatchObject({ companyName: "Another Company", emailedAt: null, verifiedAt: null });
    expect(await getDb().select().from(teamPlacements)).toHaveLength(2);
  });

  it("moves a student between groups, or out of a group, but never the leader", async () => {
    const [a, b] = [await register("a", 0, [1]), await register("b", 2)];
    await approve(a);
    await approve(b);
    const ids = async (team: string) => (await listMembers(team)).map(({ studentId }) => studentId);
    await moveStudent(semester.id, people[1]!.id, b.id, admin);
    expect([await ids(a.id), await ids(b.id)]).toEqual([["990001"], ["990002", "990003"]]);
    await moveStudent(semester.id, people[1]!.id, null, admin);
    expect(await ids(b.id)).toEqual(["990003"]);
    await moveStudent(semester.id, people[9]!.id, a.id, admin);
    expect(await ids(a.id)).toEqual(["990001", "990010"]);
    expect(await locks()).toBe(3);
    await expect(moveStudent(semester.id, people[0]!.id, b.id, admin)).rejects.toThrow("leads Group 01");
    await expect(moveStudent(semester.id, people[9]!.id, crypto.randomUUID(), admin)).rejects.toThrow("does not exist");
    expect(await ids(a.id)).toEqual(["990001", "990010"]);
    await expect(moveStudent(crypto.randomUUID(), people[9]!.id, null, admin)).rejects.toThrow("does not exist");
  });

  it("changes a group number, but never to one that is taken", async () => {
    const [a, b] = [await register("a", 0), await register("b", 1)];
    await approve(a);
    await approve(b);
    await expect(changeGroupNumber(semester.id, a.id, 2, admin)).rejects.toThrow("Another team already has Group 02");
    await changeGroupNumber(semester.id, a.id, 7, admin);
    expect(await read(a.id)).toMatchObject({ groupNumber: 7, filedAt: expect.any(Date) });
    expect([...drive.items.values()].some(({ name }) => name === "Group 07 - Invented Company")).toBe(true);
  });

  it("deletes a group with its files, frees the students and lets the leader register again", async () => {
    const team = await register("a", 0, [1]);
    await approve(team);
    await addNote(semester.id, team.id, "x", admin);
    await expect(deleteTeam(crypto.randomUUID(), team.id, admin)).rejects.toThrow("does not exist");
    await deleteTeam(semester.id, team.id, admin);
    expect(await findTeam(semester.id, team.id)).toBeNull();
    expect(await locks()).toBe(0);
    expect(await getDb().select().from(files)).toEqual([]);
    expect([...drive.items.values()].find(({ name }) => name.startsWith("Group 01"))?.trashed).toBe(true);
    expect((await getDb().select().from(activityLog)).map(({ action }) => action)).toContain("Deleted a team");
    await registerTeam(form(await quickPhoto(team.viewer), 0, [1]), team.viewer, "x");
  });

  it("lists every student with the group, the role and the company", async () => {
    const [a, b] = [await register("a", 4, [1]), await register("b", 2, [1])];
    await approve(b);
    const rows = await listWithTeams(semester.id, { byGroup: true });
    expect(rows).toHaveLength(30);
    expect(rows.slice(0, 3)).toMatchObject([
      { studentId: "990002", team: { id: b.id, groupNumber: 1, isLeader: false, companyName: "Invented Company" } },
      { studentId: "990003", team: { id: b.id, isLeader: true } },
      { studentId: "990005", team: { id: a.id, status: "pending", groupNumber: null } },
    ]);
    expect(await listWithTeams(semester.id, { show: "in-team" })).toHaveLength(3);
    expect(await listWithTeams(semester.id, { show: "without" })).toHaveLength(27);
    expect((await listWithTeams(semester.id, { show: "without" }))[0]!.team).toBeNull();
    expect(await listWithTeams(semester.id, { search: "invented comp" })).toHaveLength(3);
  });
});

describe("a semester", () => {
  it("is deleted only when it is locked and its name is typed, and takes nothing else with it", async () => {
    const team = await register("a", 0, [1]);
    await approve(team, "on");
    const [other] = await getDb().insert(semesters).values({ name: "Other", courseCode: "OTHER 1" }).returning();
    await expect(deleteSemester(semester.id, "Invented", admin.userId)).rejects.toThrow("Lock the semester first");
    await setLocked(semester.id, true, admin.userId);
    await expect(deleteSemester(semester.id, "invented", admin.userId)).rejects.toThrow("Type the name exactly");
    drive.failures.push(...Array.from({ length: 9 }, () => ({ status: 503, reason: "backendError" })));
    await expect(deleteSemester(semester.id, "Invented", admin.userId)).rejects.toThrow("Nothing was lost");
    expect(await findTeam(semester.id, team.id)).not.toBeNull();
    drive.failures.length = 0;
    await deleteSemester(semester.id, "Invented", admin.userId);
    expect((await getDb().select().from(semesters)).map(({ id }) => id)).toEqual([other!.id]);
    for (const table of [teams, files, studentLocks, teamPlacements]) expect(await getDb().select().from(table)).toEqual([]);
    expect([...drive.items.values()].find(({ name }) => name.startsWith("XYZ 1234"))?.trashed).toBe(true);
    expect(await listCompanies()).toHaveLength(1);
    expect((await getDb().select().from(activityLog)).at(-1)).toMatchObject({ action: "Deleted a semester", detail: "Invented" });
  });

  it("can be unlocked again", async () => {
    const team = await register("a", 0);
    await setLocked(semester.id, true, admin.userId);
    await expect(approve(team)).rejects.toThrow("locked");
    await setLocked(semester.id, false, admin.userId);
    await approve(team);
  });
});
