import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { placementSchema } from "@/lib/registration";
import { getDb } from "@/server/db";
import { changeRequests, teams } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { askForCompany } from "@/server/services/change-requests";
import { addFullCompany, listCompanyUse, listFullCompanies, removeFullCompany } from "@/server/services/full-companies";
import { findOwnTeam, getRegistration, registerTeam } from "@/server/services/registration";
import { approveTeam, rejectTeams } from "@/server/services/teams";
import { setLocked } from "@/server/services/semesters";
import { useTestDatabase } from "../support/database";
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

const at = (name: string) => ({ company: { name, website: "", address: "Road 1" } });
const send = async (account: string, own: number, members: number[], name: string) => {
  const viewer = await leader(account);
  await registerTeam(form(await quickPhoto(viewer), own, members, at(name)), viewer, "x");
  return { viewer, team: (await findOwnTeam(viewer.userId))!.team };
};
const markFull = (name: string) => addFullCompany(semester.id, name, admin.userId);

it("refuses a new form for a full company in every spelling, and only that company", async () => {
  await markFull("Invented Vanilla");
  for (const [index, name] of ["Invented Vanilla", "INVENTED vanilla ltd.", "Invented-Vanilla (Pvt.) Limited"].entries()) {
    await expect(send(`x${index}`, 0, [], name), name).rejects.toThrow("is full and takes no more students");
  }
  expect(await getDb().select().from(teams)).toEqual([]);
  await send("other", 1, [], "Invented Vanilla Networks");
  const waiting = await leader("banner");
  expect(await getRegistration(waiting.userId)).toMatchObject({ step: "form", full: ["Invented Vanilla"] });

  const [full] = await listFullCompanies(semester.id);
  await removeFullCompany(semester.id, full!.id, admin.userId);
  await send("again", 0, [], "Invented Vanilla");
});

it("counts the students of a company together, without rejected teams", async () => {
  await send("a", 0, [1, 2], "Vanilla");
  await send("b", 3, [4], "vanilla ltd");
  await send("c", 5, [], "Other");
  const rejected = await send("d", 6, [7], "Vanilla");
  await rejectTeams(semester.id, { ids: [rejected.team.id], reason: "Full" }, admin);
  await markFull("Never used");
  await markFull("VANILLA");
  expect(await listCompanyUse(semester.id)).toMatchObject([
    { name: "VANILLA", fullId: expect.any(String), teams: 2, students: 5 },
    { name: "Other", fullId: null, teams: 1, students: 1 },
    { name: "Never used", fullId: expect.any(String), teams: 0, students: 0 },
  ]);
  await expect(markFull("Vanilla Limited")).rejects.toThrow("already in the list");
});

it("keeps teams that registered before, but refuses a corrected form and a request for a full company", async () => {
  const before = await send("a", 0, [], "Vanilla");
  const second = await send("b", 1, [], "Vanilla");
  await markFull("Vanilla");
  await approveTeam(semester.id, before.team.id, { idCard: "on", noObjection: "on", submittedAt: before.team.submittedAt.toISOString() }, admin);
  await rejectTeams(semester.id, { ids: [second.team.id], reason: "Full" }, admin);
  const correct = async (name: string) => registerTeam(form(await quickPhoto(second.viewer), 1, [], at(name)), second.viewer, "x");
  await expect(correct("Vanilla")).rejects.toThrow("is full");
  await correct("Another");

  const request = (name: string) =>
    placementSchema.parse({ ...at(name), contactName: "C", contactDesignation: "D", contactEmail: "c@example.test", contactPhone: "01000000002", typeOfWork: "W", startsOn: "2031-02-01", endsOn: "2031-02-28" });
  await expect(askForCompany(request("vanilla"), before.viewer.userId)).rejects.toThrow("is full");
  expect(await getDb().select().from(changeRequests)).toEqual([]);
  await askForCompany(request("Another"), before.viewer.userId);
});

it("changes nothing in a locked semester", async () => {
  await markFull("Vanilla");
  const [full] = await listFullCompanies(semester.id);
  await setLocked(semester.id, true, admin.userId);
  await expect(markFull("Other")).rejects.toThrow("locked");
  await expect(removeFullCompany(semester.id, full!.id, admin.userId)).rejects.toThrow("locked");
  expect(await listFullCompanies(semester.id)).toHaveLength(1);
});
