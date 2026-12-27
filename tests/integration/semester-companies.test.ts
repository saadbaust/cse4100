import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { companyInfoSchema, placementSchema, registrationSchema } from "@/lib/registration";
import { getDb } from "@/server/db";
import { activityLog, changeRequests, companies, semesterCompanies, teamPlacements, teams } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { approveRequest, askForCompany, listRequests } from "@/server/services/change-requests";
import { fillChosenCompany, findOwnTeam, getRegistration, registerTeam } from "@/server/services/registration";
import {
  addFullCompany, deleteCompany, editCompany, fillMain, findSemesterCompany, listCompanyChoices, listSemesterCompanies, mergeCompanies, setFull, setMain,
} from "@/server/services/semester-companies";
import { createSemester, describeSemester, semesterSchema, setLocked } from "@/server/services/semesters";
import { approveTeam, editPlacement, rejectTeams, tryToFile, verifyCompany } from "@/server/services/teams";
import { useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import "../support/fake-google";
import { form, leader, person, prepareSemester, quickPhoto, semester } from "../support/registration";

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

const at = (name: string, change: object = {}) => ({ company: { name, website: "", address: `Road of ${name}` }, ...change });
async function send(account: string, own: number, members: number[], name: string, change: object = {}) {
  const viewer = await leader(account);
  await registerTeam(form(await quickPhoto(viewer), own, members, at(name, change)), viewer, "x");
  return { viewer, team: (await findOwnTeam(viewer.userId))!.team };
}
type Sent = Awaited<ReturnType<typeof send>>;
const approve = ({ team }: Sent) => approveTeam(semester.id, team.id, { idCard: "on", noObjection: "on", submittedAt: team.submittedAt.toISOString() }, admin);
const list = () => listSemesterCompanies(semester.id);
const row = async (name: string) => (await list()).find(({ info }) => info.companyName === name)!;
const short = async () => (await list()).map(({ info, isMain, isFull, entries }) => [info.companyName, isMain ? "main" : "", isFull ? "full" : "", entries.length]);
const placement = async ({ team }: Sent) => (await getDb().select().from(teamPlacements).where(eq(teamPlacements.teamId, team.id))).find(({ isActive }) => isActive)!;
const main = async (name: string) => setMain(semester.id, (await row(name)).key, true, admin.userId);
const placementOf = (name: string) =>
  placementSchema.parse({ ...at(name), contactName: "C", contactDesignation: "D", contactEmail: "c@example.test", contactPhone: "01000000002", typeOfWork: "W", startsOn: "2031-02-01", endsOn: "2031-02-28" });

describe("the list", () => {
  it("has only the companies of waiting and approved groups, not a changed or rejected one", async () => {
    const a = await send("a", 0, [1, 2], "Vanilla");
    await send("b", 3, [], "Vanilla");
    const rejected = await send("c", 4, [], "Wrong");
    await rejectTeams(semester.id, { ids: [rejected.team.id], reason: "Wrong" }, admin);
    await approve(a);
    expect(await list()).toMatchObject([{ info: { companyName: "Vanilla" }, students: 4, similar: false, entries: [{ groupNumber: 1 }, { status: "pending" }] }]);
    await editPlacement(semester.id, a.team.id, placementOf("Corrected"), admin);
    expect(await short()).toEqual([["Corrected", "", "", 1], ["Vanilla", "", "", 1]]);
  });

  it("shows different details as different rows, side by side", async () => {
    await send("a", 0, [], "Other");
    await send("b", 1, [2], "Vanilla");
    await send("c", 3, [], "vanilla ltd.", { contactName: "Another Contact" });
    expect((await list()).map(({ info, similar }) => [info.companyName, similar])).toEqual([["Vanilla", true], ["vanilla ltd.", true], ["Other", false]]);
  });
});

describe("a main company", () => {
  it("gives its details to all merged groups, which keep their dates and steps", async () => {
    const [a, b, c] = [await send("a", 0, [], "Vanilla"), await send("b", 1, [], "IT vanila", { contactName: "Typo", typeOfWork: "Networks" }), await send("c", 2, [], "Other")];
    await approve(a);
    await approve(b);
    await verifyCompany(semester.id, b.team.id, admin);
    await getDb().update(teamPlacements).set({ emailedAt: new Date() }).where(eq(teamPlacements.teamId, b.team.id));
    const [good, typo] = [await row("Vanilla"), await row("IT vanila")];
    const input = { keys: [good.key, typo.key], keep: good.key };
    const renamed = await mergeCompanies(semester.id, input, admin.userId);
    expect(renamed).toEqual([b.team.id]);
    for (const id of renamed) await tryToFile(id);
    expect(await placement(b)).toMatchObject({
      companyName: "Vanilla", address: "Road of Vanilla", contactName: "Contact", typeOfWork: "Networks", emailedAt: expect.any(Date), verifiedAt: expect.any(Date),
    });
    expect([...drive.items.values()].some(({ name }) => name === "Group 02 - Vanilla")).toBe(true);
    expect((await getDb().select().from(companies)).map(({ name }) => name).sort()).toEqual(["IT vanila", "Vanilla"]);
    expect(await short()).toEqual([["Vanilla", "main", "", 2], ["Other", "", "", 1]]);
    expect(await placement(c)).toMatchObject({ companyName: "Other" });
    await expect(mergeCompanies(semester.id, input, admin.userId)).rejects.toThrow("changed in the meantime");
    expect((await getDb().select().from(activityLog).where(eq(activityLog.action, "Merged companies")))[0]!.detail).toBe("IT vanila → Vanilla");
  });

  it("is offered to leaders without its contact, and fills in the form of the one who chooses it", async () => {
    await send("a", 0, [], "Vanilla");
    await main("Vanilla");
    const viewer = await leader("b");
    const registration = await getRegistration(viewer.userId);
    expect(registration).toMatchObject({ step: "form", choices: { mains: [{ name: "Vanilla", address: "Road of Vanilla", isFull: false }], full: [] } });
    expect(JSON.stringify(registration)).not.toMatch(/example\.test|0100000|Contact/);

    const { mains } = await listCompanyChoices(semester.id);
    const empty = { company: { name: "", website: "", address: "" }, contactName: "", contactDesignation: "", contactEmail: "", contactPhone: "" };
    const typed = form(await quickPhoto(viewer), 1);
    const values = registrationSchema.parse(await fillChosenCompany({ ...typed, ...empty, mainId: mains[0]!.id }, viewer.userId));
    await registerTeam(values, viewer, "x");
    expect((await findOwnTeam(viewer.userId))!.placement).toMatchObject({ companyName: "Vanilla", contactName: "Contact", contactEmail: "hr@example.test" });
    await expect(fillChosenCompany({ mainId: crypto.randomUUID() }, viewer.userId)).rejects.toThrow("not in the list any more");

    // The same details, typed by hand, belong to the main company too.
    await send("c", 2, [], "Vanilla");
    expect(await short()).toEqual([["Vanilla", "main", "", 3]]);
  });

  it("never replaces what somebody typed, so a wrong email can be corrected after a rejection", async () => {
    const wrong = await send("a", 0, [], "Vanilla", { contactEmail: "wrong@example.test" });
    await main("Vanilla");
    await rejectTeams(semester.id, { ids: [wrong.team.id], reason: "Wrong email" }, admin);
    const { previous } = (await getRegistration(wrong.viewer.userId)) as { previous: { placement: object } };
    expect(previous.placement).toMatchObject({ companyName: "Vanilla", contactEmail: "wrong@example.test" });

    const right = { contactEmail: "right@example.test", contactName: "Right Contact" };
    await registerTeam(form(await quickPhoto(wrong.viewer), 0, [], at("Vanilla", right)), wrong.viewer, "x");
    expect(await placement(wrong)).toMatchObject({ companyName: "Vanilla", ...right });
    // The old main company stays beside the new one until a teacher merges them. The new one can be the main one.
    const rows = await list();
    expect(rows.map(({ info, isMain, similar, entries }) => [info.contactEmail, isMain, similar, entries.length])).toEqual([["wrong@example.test", true, true, 0], ["right@example.test", false, true, 1]]);
    await expect(setMain(semester.id, rows[1]!.key, true, admin.userId)).rejects.toThrow("Tick both companies and merge them");
    await mergeCompanies(semester.id, { keys: rows.map(({ key }) => key), keep: rows[1]!.key }, admin.userId);
    expect(await list()).toMatchObject([{ info: { companyName: "Vanilla", ...right }, isMain: true, similar: false, entries: [{ teamId: wrong.team.id }] }]);

    // The same for a request of a leader and for a change by a teacher.
    await approve({ ...wrong, team: (await findOwnTeam(wrong.viewer.userId))!.team });
    await askForCompany(placementOf("vanilla"), wrong.viewer.userId);
    const [request] = await listRequests(wrong.team.id);
    await approveRequest(semester.id, wrong.team.id, request!.id, false, admin.userId);
    expect(await placement(wrong)).toMatchObject({ companyName: "vanilla", contactEmail: "c@example.test" });
    await editPlacement(semester.id, wrong.team.id, { ...placementOf("Vanilla"), contactEmail: "teacher@example.test" }, admin);
    expect(await placement(wrong)).toMatchObject({ companyName: "Vanilla", contactEmail: "teacher@example.test" });
  });

  it("changes for all its groups at once, also its name", async () => {
    const [a, b] = [await send("a", 0, [], "Vanilla"), await send("b", 1, [], "Vanilla")];
    await main("Vanilla");
    await approve(a);
    const info = companyInfoSchema.parse({ ...(await row("Vanilla")).info, website: "www.example.com", companyName: "Vanilla Systems", contactName: "New Contact" });
    expect(await editCompany(semester.id, (await row("Vanilla")).key, info, admin.userId)).toEqual([a.team.id]);
    for (const team of [a, b]) expect(await placement(team)).toMatchObject({ companyName: "Vanilla Systems", contactName: "New Contact", website: "https://www.example.com/" });
    expect(await short()).toEqual([["Vanilla Systems", "main", "", 2]]);
    await send("c", 2, [], "Other");
    await main("Other");
    await expect(editCompany(semester.id, (await row("Other")).key, info, admin.userId)).rejects.toThrow("already has this name");
  });

  it("needs complete details, because leaders don't type them", async () => {
    const a = await send("a", 0, [], "Vanilla");
    await getDb().update(teamPlacements).set({ contactName: "+880 1000 000000" }).where(eq(teamPlacements.teamId, a.team.id));
    await expect(main("Vanilla")).rejects.toThrow("Correct “Vanilla” with Edit first. Write a person's name");
    const { key, info } = await row("Vanilla");
    await editCompany(semester.id, key, companyInfoSchema.parse({ ...info, website: "", contactName: "Right Name" }), admin.userId);
    await main("Vanilla");
    await setMain(semester.id, (await row("Vanilla")).key, false, admin.userId);
    expect(await short()).toEqual([["Vanilla", "", "", 1]]);
    expect(await getDb().select().from(semesterCompanies)).toEqual([]);
  });
});

describe("a full company", () => {
  it("is refused in every spelling, but teams that registered before and teachers are not affected", async () => {
    const before = await send("a", 0, [], "Vanilla");
    const second = await send("b", 1, [], "Vanilla");
    const other = await send("c", 2, [], "Other");
    await main("Vanilla");
    await setFull(semester.id, (await row("Vanilla")).key, true, admin.userId);
    await approve(before);
    await approve(other);
    await expect(send("d", 3, [], "VANILLA (Pvt.) ltd.")).rejects.toThrow("is full and takes no more students");
    await rejectTeams(semester.id, { ids: [second.team.id], reason: "Full" }, admin);
    await expect(registerTeam(form(await quickPhoto(second.viewer), 1, [], at("Vanilla")), second.viewer, "x")).rejects.toThrow("is full");
    await expect(askForCompany(placementOf("vanilla"), other.viewer.userId)).rejects.toThrow("is full");
    expect(await getDb().select().from(changeRequests)).toEqual([]);
    expect((await describeSemester(semester)).fullCompanies).toEqual(["Vanilla"]);
    await editPlacement(semester.id, other.team.id, placementOf("Vanilla"), admin);
    expect(await short()).toEqual([["Vanilla", "main", "full", 1], ["Vanilla", "", "full", 1]]);

    await setFull(semester.id, (await row("Vanilla")).key, false, admin.userId);
    await send("e", 3, [], "Vanilla");
    expect(await short()).toEqual([["Vanilla", "main", "", 2], ["Vanilla", "", "", 1]]);
  });

  it("stays full after a merge, and an approved request keeps its own details", async () => {
    const a = await send("a", 0, [], "Vanilla");
    await approve(await send("b", 1, [], "Vanila"));
    await approve(a);
    await askForCompany(placementOf("Next"), a.viewer.userId);
    await send("c", 2, [], "Next");
    await main("Next");
    const [request] = await listRequests(a.team.id);
    await approveRequest(semester.id, a.team.id, request!.id, false, admin.userId);
    expect(await placement(a)).toMatchObject({ companyName: "Next", contactName: "C" });
    await addFullCompany(semester.id, "Vanila", admin.userId);
    const rows = await list();
    expect(rows).toHaveLength(3);
    await mergeCompanies(semester.id, { keys: rows.map(({ key }) => key), keep: rows.find(({ isMain }) => isMain)!.key }, admin.userId);
    expect(await short()).toEqual([["Next", "main", "full", 3]]);
  });
});

it("deletes only a company without a group", async () => {
  await send("a", 0, [], "Vanilla");
  await main("Vanilla");
  await addFullCompany(semester.id, "Never used", admin.userId);
  await expect(deleteCompany(semester.id, (await row("Vanilla")).key, admin.userId)).rejects.toThrow("still has this company");
  await deleteCompany(semester.id, (await row("Never used")).key, admin.userId);
  expect(await short()).toEqual([["Vanilla", "main", "", 1]]);
});

it("belongs to one semester and changes nothing in a locked one", async () => {
  await send("a", 0, [], "Vanilla");
  await main("Vanilla");
  const { key, info } = await row("Vanilla");
  const other = await createSemester(semesterSchema.parse({ name: "Other", courseCode: "OTHER 1", registrationOpensAt: "", registrationClosesAt: "", documentsDueAt: "", registrationSwitch: "open", registrationsPerHour: 5 }), admin.userId);
  expect(await listSemesterCompanies(other)).toEqual([]);
  expect(await findSemesterCompany(other, key)).toBeNull();
  await expect(setFull(other, key, true, admin.userId)).rejects.toThrow("changed in the meantime");
  await expect(fillMain({ mainId: key }, async () => other)).rejects.toThrow("not in the list any more");

  await setLocked(semester.id, true, admin.userId);
  const edited = companyInfoSchema.parse({ ...info, website: "" });
  const changes = [
    () => setMain(semester.id, key, false, admin.userId), () => setFull(semester.id, key, true, admin.userId), () => addFullCompany(semester.id, "X", admin.userId),
    () => editCompany(semester.id, key, edited, admin.userId), () => deleteCompany(semester.id, key, admin.userId), () => mergeCompanies(semester.id, { keys: [key, key], keep: key }, admin.userId),
  ];
  for (const work of changes) await expect(work()).rejects.toThrow("locked");
  expect(await getDb().select().from(teams)).toHaveLength(1);
});
