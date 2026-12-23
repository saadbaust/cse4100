import { eq } from "drizzle-orm";
import { readSheet } from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/server/db";
import { activityLog, students } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { backUpSemester, listLastBackups } from "@/server/services/backup";
import { findOwnTeam, registerTeam } from "@/server/services/registration";
import { deleteSemester, setLocked } from "@/server/services/semesters";
import { addNote, approveTeam, moveStudent } from "@/server/services/teams";
import { useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import "../support/fake-google";
import { form, leader, people, person, prepareSemester, quickPhoto, semester } from "../support/registration";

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
const excel = () => [...drive.items.values()].filter(({ name }) => name.endsWith(".xlsx"));

it("saves everything about a semester in an Excel file that can be read again", async () => {
  await getDb().update(students).set({ name: "=1+1 <&> রহিম" }).where(eq(students.id, people[1]!.id));
  const viewer = await leader("a");
  await registerTeam(form(await quickPhoto(viewer), 0, [1]), viewer, "192.0.2.1");
  const { team } = (await findOwnTeam(viewer.userId))!;
  await approveTeam(semester.id, team.id, { idCard: "on", noObjection: "on", submittedAt: team.submittedAt.toISOString() }, admin);
  await moveStudent(semester.id, people[7]!.id, "new", admin);
  await addNote(semester.id, team.id, "First line\nSecond line", admin);
  const name = await backUpSemester(semester.id, admin.userId);

  const [file] = excel();
  expect(file).toMatchObject({ name });
  expect(drive.items.get(file!.parents[0]!)!.name).toBe("Industrial Training Backups");
  const list = await readSheet(file!.content, "Students");
  expect(list).toHaveLength(31);
  expect(list[0]!.slice(0, 5)).toEqual(["Student ID", "Name", "Section", "Group", "Role"]);
  expect(list[2]!.slice(0, 5)).toEqual(["990002", "=1+1 <&> রহিম", null, "Group 01", "Member"]);
  const groups = await readSheet(file!.content, "Groups");
  expect(groups[1]).toEqual(expect.arrayContaining(["Group 01", "approved", "990001", "Invented Company", "hr@example.test", "10 Jan 2031"]));
  expect(groups[2]!.slice(0, 3)).toEqual(["Group 02", "approved", "990008"]);
  expect((await readSheet(file!.content, "Notes"))[1]).toEqual(expect.arrayContaining(["First line\nSecond line"]));
  expect(JSON.stringify([groups, await readSheet(file!.content, "History")])).not.toMatch(/192\.0\.2\.1|drive-refresh/);
  expect((await listLastBackups()).get(semester.id)).toMatchObject({ name });
});

it("keeps the backup when the semester is deleted", async () => {
  await backUpSemester(semester.id, admin.userId);
  await setLocked(semester.id, true, admin.userId);
  await deleteSemester(semester.id, "Invented", admin.userId);
  expect(excel()).toMatchObject([{ trashed: false }]);
  await expect(backUpSemester(semester.id, admin.userId)).rejects.toThrow("does not exist");
});

it("says so when Google Drive fails, and does not call it a backup", async () => {
  drive.failures.push(...Array.from({ length: 12 }, () => ({ status: 503, reason: "backendError" })));
  await expect(backUpSemester(semester.id, admin.userId)).rejects.toThrow("Nothing was lost");
  drive.failures.length = 0;
  drive.revoked = true;
  await expect(backUpSemester(semester.id, admin.userId)).rejects.toThrow("not connected");
  expect(excel()).toEqual([]);
  expect((await getDb().select().from(activityLog)).map(({ action }) => action)).not.toContain("Made a backup");
});
