import { zipSync } from "fflate";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db";
import { activityLog, companies, files, semesters, semesterTeachers, staff, teamPlacements, teams } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { listCompanies, mergeCompanies } from "@/server/services/companies";
import { getEmailText, listCompanyEmails, saveEmailText } from "@/server/services/company-email";
import { getCrLists } from "@/server/services/cr-lists";
import { findFile, finishUpload } from "@/server/services/files";
import { findOwnTeam, registerTeam } from "@/server/services/registration";
import { createSemester, semesterSchema, setLocked } from "@/server/services/semesters";
import { finishTeamFile, listTeamFiles, removeTeamFile, startTeamFile } from "@/server/services/team-files";
import { approveTeam, changeGroupNumber, changeLeader, deleteTeam, listTeams, moveStudent, rejectTeams, tryToFile, undoApproval, verifyCompany } from "@/server/services/teams";
import { tidyUp } from "@/server/services/tidy";
import { useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import "../support/fake-google";
import { form, leader, people, person, prepareSemester, quickPhoto, semester } from "../support/registration";

let database: Awaited<ReturnType<typeof useTestDatabase>>;
let owner: Viewer;
beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await prepareSemester();
  owner = await person("owner", "super");
});

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(crypto.randomUUID())]);
const pdf = () => Buffer.from(`%PDF-1.7 ${crypto.randomUUID()}`);
const slides = (extra: object = {}) => Buffer.from(zipSync({ "[Content_Types].xml": new Uint8Array(3), "ppt/presentation.xml": new Uint8Array(3), ...extra }));

async function approved(name: string, own: number, members: number[] = [], company = "Invented Company") {
  const viewer = await leader(name);
  const values = form(await quickPhoto(viewer), own, members, { company: { name: company, website: "example.com", address: `Road of ${company}` } });
  await registerTeam(values, viewer, "x");
  const { team } = (await findOwnTeam(viewer.userId))!;
  await approveTeam(semester.id, team.id, { idCard: "on", noObjection: "on", submittedAt: team.submittedAt.toISOString() }, owner);
  return { viewer, id: team.id };
}
async function send(viewer: Viewer, kind: string, type: string, data: Buffer, finish = true) {
  const { fileId, uploadUrl } = await startTeamFile({ kind, name: "IMG 0001 (final).bin", type, size: data.length }, viewer, "https://app.example.test");
  await fetch(uploadUrl, { method: "PUT", body: new Uint8Array(data) });
  if (finish) await finishTeamFile(fileId, viewer);
  return fileId;
}
const names = async (id: string) => (await listTeamFiles(id)).flatMap((group) => group.files.map(({ name }) => name));
const inDrive = () => [...drive.items.values()].filter(({ mimeType }) => !mimeType.includes("folder")).map(({ name }) => name).sort();

describe("files after the visit", () => {
  it("get the same kind of name and lie in the folder of the group", async () => {
    const { viewer, id } = await approved("a", 0);
    await send(viewer, "photo", "image/png", png());
    await send(viewer, "photo", "image/png", png());
    await send(viewer, "marking", "application/pdf", pdf());
    await send(viewer, "presentation", PPTX, slides());
    const all = ["Group 01 - Photo 1.png", "Group 01 - Photo 2.png", "Group 01 - Signed marking.pdf", "Group 01 - Presentation.pptx"];
    expect(await names(id)).toEqual(all);
    expect(inDrive()).toEqual([...all].sort());
    const folderOf = (name: string) => drive.items.get([...drive.items.values()].find((item) => item.name === name)!.parents[0]!)!.name;
    expect([folderOf(all[0]!), folderOf(all[2]!), folderOf(all[3]!)]).toEqual(["Photos", "Documents", "Documents"]);
    expect((await listTeams(semester.id))[0]!.uploaded.sort()).toEqual(["marking", "photo", "presentation"]);

    await changeGroupNumber(semester.id, id, 7, owner);
    expect((await names(id))[0]).toBe("Group 07 - Photo 1.png");
    expect(inDrive()).toContain("Group 07 - Presentation.pptx");
  });

  it("allow five photos, also when many arrive at the same moment, and use a free number again", async () => {
    const { viewer, id } = await approved("a", 0);
    for (let i = 0; i < 3; i++) await send(viewer, "photo", "image/png", png());
    const waiting = await Promise.all([1, 2, 3, 4].map(() => send(viewer, "photo", "image/png", png(), false)));
    const results = await Promise.allSettled(waiting.map((fileId) => finishTeamFile(fileId, viewer)));
    expect(results.filter(({ status }) => status === "rejected")).toHaveLength(2);
    expect(await names(id)).toEqual([1, 2, 3, 4, 5].map((n) => `Group 01 - Photo ${n}.png`));
    expect(inDrive()).toHaveLength(5);
    await expect(send(viewer, "photo", "image/png", png())).rejects.toThrow("already have 5 photos");
    const second = (await listTeamFiles(id))[0]!.files[1]!;
    await removeTeamFile(second.id, viewer);
    await send(viewer, "photo", "image/png", png());
    expect((await names(id))[1]).toBe("Group 01 - Photo 2.png");
  });

  it("replace the one before, and a double click keeps the new one", async () => {
    const { viewer, id } = await approved("a", 0);
    const first = await send(viewer, "marking", "application/pdf", pdf());
    const second = await send(viewer, "marking", "application/pdf", pdf(), false);
    await Promise.allSettled([finishTeamFile(second, viewer), finishTeamFile(second, viewer)]);
    expect((await getDb().select().from(files).where(eq(files.kind, "marking"))).map((file) => file.id)).toEqual([second]);
    expect(await names(id)).toEqual(["Group 01 - Signed marking.pdf"]);
    expect(inDrive()).toEqual(["Group 01 - Signed marking.pdf"]);
    expect(first).not.toBe(second);
  });

  it("must be what they say, and never too large", async () => {
    const { viewer, id } = await approved("a", 0);
    await expect(send(viewer, "photo", "image/png", Buffer.from("MZ program"))).rejects.toThrow("not a real PNG");
    await expect(send(viewer, "presentation", PPTX, Buffer.from(zipSync({ "word/document.xml": new Uint8Array(3) })))).rejects.toThrow("not a real PPTX");
    await expect(send(viewer, "presentation", PPTX, slides({ "ppt/vbaProject.bin": new Uint8Array(3) }))).rejects.toThrow("not a real PPTX");
    await expect(send(viewer, "marking", "image/png", png())).rejects.toThrow("PDF, up to 20 MB");
    await expect(startTeamFile({ kind: "photo", name: "a.png", type: "image/png", size: 10_000_001 }, viewer, "x")).rejects.toThrow("up to 10 MB");
    await expect(startTeamFile({ kind: "id-card", name: "a.png", type: "image/png", size: 5 }, viewer, "x")).rejects.toThrow();
    expect([await names(id), inDrive()]).toEqual([[], []]);
    // A photo can't be finished as something else, which would avoid the limit.
    const photo = await send(viewer, "photo", "image/png", png(), false);
    await expect(finishUpload("id-card", photo, viewer.userId)).rejects.toThrow("not open any more");
  });

  it("belong to the group alone", async () => {
    const a = await approved("a", 0);
    const b = await approved("b", 1);
    const file = await send(a.viewer, "marking", "application/pdf", pdf());
    expect((await findFile(a.viewer, file))?.id).toBe(file);
    expect((await findFile(owner, file))?.id).toBe(file);
    expect(await findFile(await person("stranger-teacher", "teacher"), file)).toBeNull();
    expect(await findFile(b.viewer, file)).toBeNull();
    await expect(removeTeamFile(file, b.viewer)).rejects.toThrow("already removed");
    const waiting = await send(a.viewer, "photo", "image/png", png(), false);
    await expect(finishTeamFile(waiting, b.viewer)).rejects.toThrow("not open any more");
    const [card] = await getDb().select().from(files).where(eq(files.kind, "id-card"));
    expect(await findFile(a.viewer, card!.id)).toBeNull();
    await expect(removeTeamFile(card!.id, a.viewer)).rejects.toThrow("already removed");

    await changeLeader(semester.id, a.id, { leaderId: people[0]!.id, phone: "01000000000", email: "new@example.test" }, owner);
    expect(await findFile(a.viewer, file)).toBeNull();
    await expect(send(a.viewer, "photo", "image/png", png())).rejects.toThrow("after your team is approved");
  });

  it("can't be changed before the approval, after an undo or in a locked semester", async () => {
    const waiting = await leader("w");
    await registerTeam(form(await quickPhoto(waiting), 5), waiting, "x");
    await expect(send(waiting, "photo", "image/png", png())).rejects.toThrow("after your team is approved");
    const { viewer, id } = await approved("a", 0);
    const file = await send(viewer, "photo", "image/png", png());
    await undoApproval(semester.id, id, false, owner);
    await expect(removeTeamFile(file, viewer)).rejects.toThrow("after your team is approved");
    const b = await approved("b", 1);
    const late = await send(b.viewer, "photo", "image/png", png());
    await setLocked(semester.id, true, owner.userId);
    await expect(removeTeamFile(late, b.viewer)).rejects.toThrow();
    await expect(send(b.viewer, "photo", "image/png", png())).rejects.toThrow();
  });

  it("are cleaned up after a stopped upload, and stay in Google's trash after a group is deleted", async () => {
    const { viewer, id } = await approved("a", 0);
    await send(viewer, "photo", "image/png", png(), false);
    const kept = await send(viewer, "marking", "application/pdf", pdf());
    await getDb().update(files).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) });
    await tidyUp();
    expect((await getDb().select().from(files).where(eq(files.kind, "marking"))).map((file) => file.id)).toEqual([kept]);
    expect(inDrive()).toEqual(["Group 01 - Signed marking.pdf"]);
    await deleteTeam(semester.id, id, owner);
    expect(await getDb().select().from(files)).toEqual([]);
    expect(inDrive()).toEqual(["Group 01 - Signed marking.pdf"]);
    expect([...drive.items.values()].find(({ name }) => name.startsWith("Group 01 - Invented"))!.trashed).toBe(true);
  });
});

describe("the email to a company", () => {
  it("is filled in for each group, and a new semester starts with the same text", async () => {
    await approved("a", 0, [1]);
    await moveStudent(semester.id, people[9]!.id, "new", owner);
    await saveEmailText(semester.id, { subject: "{{group}} for {{company}}", body: "Dear {{contact}},\n{{students}}\n{{start}}\n{{teacher}}" }, owner.userId);
    const [saved] = await getDb().select().from(semesters);
    const emails = await listCompanyEmails(saved!, owner);
    expect(emails).toHaveLength(2);
    expect(emails[0]).toMatchObject({
      group: "Group 01", to: "hr@example.test", subject: "Group 01 for Invented Company", emailedAt: null,
      body: "Dear Contact,\n1. O'Invented রহিম - 990001\n2. Invented Student 2 - 990002\n10 Jan 2031\nowner",
    });
    expect(emails[1]).toMatchObject({ group: "Group 02", company: "", to: "" });
    const next = await createSemester(
      semesterSchema.parse({ name: "Next", courseCode: "ABC 1", registrationOpensAt: "", registrationClosesAt: "", documentsDueAt: "", registrationSwitch: "closed", registrationsPerHour: 30 }), owner.userId,
    );
    const [copy] = await getDb().select().from(semesters).where(eq(semesters.id, next));
    expect(getEmailText(copy!).subject).toBe("{{group}} for {{company}}");
    await saveEmailText(next, null, owner.userId);
    await setLocked(semester.id, true, owner.userId);
    await expect(saveEmailText(semester.id, null, owner.userId)).rejects.toThrow("locked");
  });
});

it("signs the email as the course teacher of the semester, whoever sends it", async () => {
  await approved("a", 0);
  const [first, second] = [await person("first", "teacher"), await person("second", "teacher")];
  const contact = { designation: "Lecturer", phone: "01000000009", showPhone: false };
  await getDb().update(staff).set({ ...contact, displayName: "First Teacher" }).where(eq(staff.userId, first.userId));
  await getDb().insert(semesterTeachers).values([second, first].map(({ userId }) => ({ semesterId: semester.id, userId })));
  await saveEmailText(semester.id, { subject: "x", body: "To\nHR,\n{{company}}\n\n{{teacher}}\n{{teacher_title}}\nContact No: {{teacher_phone}}\nEmail: {{teacher_email}}" }, owner.userId);
  const body = async (viewer: Viewer) => (await listCompanyEmails((await getDb().select().from(semesters))[0]!, viewer))[0]!.body.split("\n\n")[1];
  // The number is hidden, so only its owner uses it.
  expect(await body(owner)).toBe("First Teacher\nLecturer\nEmail: first@example.test");
  expect(await body(first)).toBe("First Teacher\nLecturer\nContact No: 01000000009\nEmail: first@example.test");
  expect(await body(second)).toBe("second\nEmail: second@example.test");
  await getDb().update(staff).set({ showPhone: true }).where(eq(staff.userId, first.userId));
  expect(await body(owner)).toContain("Contact No: 01000000009");
});

describe("companies", () => {
  it("are listed with their groups, and several spellings become one", async () => {
    const a = await approved("a", 0, [], "ABC Tech Ltd.");
    const b = await approved("b", 1, [], "abc tech");
    const c = await approved("c", 2, [], "ABC TECH LTD.");
    await approved("d", 3, [], "Other Company");
    await verifyCompany(semester.id, a.id, owner);
    await getDb().update(teamPlacements).set({ emailedAt: new Date() }).where(eq(teamPlacements.teamId, b.id));

    const before = await listCompanies();
    expect(before.map(({ name, similar, entries }) => [name, similar, entries.length])).toEqual([["abc tech", true, 1], ["ABC Tech Ltd.", true, 2], ["Other Company", false, 1]]);
    const renamed = await mergeCompanies({ keys: [before[0]!.key, before[1]!.key], keep: before[1]!.key }, owner.userId);
    expect(renamed).toEqual([b.id]);
    for (const id of renamed) await tryToFile(id);
    const after = await listCompanies();
    expect(after.map(({ name, similar, entries }) => [name, similar, entries.length])).toEqual([["ABC Tech Ltd.", false, 3], ["Other Company", false, 1]]);
    const [moved] = await getDb().select().from(teamPlacements).where(eq(teamPlacements.teamId, b.id));
    expect(moved).toMatchObject({ companyName: "ABC Tech Ltd.", address: "Road of ABC Tech Ltd.", contactEmail: "hr@example.test", emailedAt: expect.any(Date) });
    expect([...drive.items.values()].some(({ name }) => name === "Group 02 - ABC Tech Ltd")).toBe(true);
    expect(await getDb().select().from(companies)).toHaveLength(1);
    expect((await getDb().select().from(activityLog).where(eq(activityLog.action, "Merged companies")))[0]!.detail).toBe("abc tech → ABC Tech Ltd.");
    expect(c.id).toBeTruthy();
  });

  it("stay as written in a locked semester, and an old page can't merge twice", async () => {
    await approved("a", 0, [], "First Name");
    await approved("b", 1, [], "Second Name");
    await setLocked(semester.id, true, owner.userId);
    const list = await listCompanies();
    const input = { keys: list.map(({ key }) => key), keep: list.find(({ name }) => name === "First Name")!.key };
    expect(await mergeCompanies(input, owner.userId)).toEqual([]);
    expect((await listCompanies()).map(({ name, entries }) => [name, entries.length])).toEqual([["First Name", 2]]);
    expect((await getDb().select().from(teamPlacements)).map(({ companyName }) => companyName).sort()).toEqual(["First Name", "Second Name"]);
    await expect(mergeCompanies(input, owner.userId)).rejects.toThrow("changed in the meantime");
  });
});

it("writes messages for the CR without phone numbers or emails", async () => {
  const a = await approved("a", 0, [1]);
  await send(a.viewer, "photo", "image/png", png());
  const waiting = await leader("w");
  await registerTeam(form(await quickPhoto(waiting), 5, [6]), waiting, "x");
  const refused = await leader("r");
  await registerTeam(form(await quickPhoto(refused), 10, [11]), refused, "x");
  const { team } = (await findOwnTeam(refused.userId))!;
  await rejectTeams(semester.id, { ids: [team.id], reason: "A private invented reason" }, owner);
  const lists = await getCrLists(semester);
  const [without, pending, rejected, missing] = lists;
  expect(lists.map(({ title, count }) => [title, count])).toEqual([
    ["Students without a team", 26], ["Teams waiting for approval", 1], ["Rejected teams", 1], ["Groups with missing documents", 1],
  ]);
  expect(rejected!.text).toContain("1. Invented Company\n   990011 Invented Student 11 (leader)\n   990012 Invented Student 12");
  expect(without!.text).toContain("1. 990003 Invented Student 3");
  expect(without!.text).toContain("Teams that can take more members: Group 01 (O'Invented রহিম)");
  expect(pending!.text).toContain("990006 Invented Student 6 (leader)\n   990007 Invented Student 7");
  expect(missing!.text).toContain("1. Group 01 (O'Invented রহিম): Signed marking, Presentation");
  expect(lists.map(({ text }) => text).join()).not.toMatch(/01000000000|@|private invented reason/);
  expect(await getDb().select().from(teams)).toHaveLength(3);

  // Once every student of the rejected team is in another team, nobody has to be told any more.
  await moveStudent(semester.id, people[10]!.id, a.id, owner);
  expect((await getCrLists(semester))[2]!.count).toBe(1);
  await moveStudent(semester.id, people[11]!.id, a.id, owner);
  expect((await getCrLists(semester))[2]!.count).toBe(0);
});
