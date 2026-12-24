import { eq } from "drizzle-orm";
import { readSheet } from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/server/db";
import { students } from "@/server/db/schema";
import { findOwnTeam, registerTeam } from "@/server/services/registration";
import { exportStudents } from "@/server/services/student-export";
import { approveTeam, moveStudent } from "@/server/services/teams";
import { useTestDatabase } from "../support/database";
import "../support/fake-google";
import { form, leader, people, person, prepareSemester, quickPhoto, semester } from "../support/registration";

let database: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await prepareSemester();
});

it("writes every student twice, sorted by student and by group", async () => {
  const admin = await person("owner", "super");
  await getDb().update(students).set({ name: "=1+1 <&> রহিম", studentId: "9909999999999123" }).where(eq(students.id, people[1]!.id));
  const first = await leader("a");
  await registerTeam(form(await quickPhoto(first), 0, [1]), first, "192.0.2.1");
  const second = await leader("b");
  await registerTeam(form(await quickPhoto(second), 4, [5]), second, "192.0.2.2");
  const { team } = (await findOwnTeam(first.userId))!;
  await approveTeam(semester.id, team.id, { idCard: "on", noObjection: "on", submittedAt: team.submittedAt.toISOString() }, admin);
  await moveStudent(semester.id, people[7]!.id, "new", admin);

  const { name, data } = await exportStudents(semester);
  expect(name).toBe(`${semester.name} - Students.xlsx`);
  const byStudent = await readSheet(Buffer.from(data), "Student wise");
  const byGroup = await readSheet(Buffer.from(data), "Group wise");

  expect(byStudent[0]).toEqual(["SL", "Student ID", "Name", "Section", "Group", "Role", "Company", "Status"]);
  const ids = byStudent.slice(1).map((row) => String(row[1]));
  expect(ids).toHaveLength(30);
  expect(ids).toEqual([...ids].sort());
  expect(byStudent.slice(1).map((row) => row[0])).toEqual(ids.map((_, index) => index + 1));
  // A long ID keeps all digits, and a name never becomes a formula.
  expect(byStudent.find((row) => row[1] === "9909999999999123")!.slice(2)).toEqual(["=1+1 <&> রহিম", null, "Group 01", "Member", "Invented Company", "Approved"]);

  const bands = byGroup.slice(1).filter((row) => row[1] === null).map((row) => row[0]);
  expect(bands).toEqual(["Group 01 · Invented Company · 2 students", "Group 02 · No company yet · 1 student", "Waiting for approval · 2 students", "Without a group · 25 students"]);
  const rows = byGroup.slice(1).filter((row) => row[1] !== null);
  expect(rows.map((row) => String(row[1])).sort()).toEqual(ids);
  expect(rows.slice(0, 6).map((row) => [row[0], row[4], row[5], row[7]])).toEqual([
    [1, "Group 01", "Leader", "Approved"],
    [2, "Group 01", "Member", "Approved"],
    [1, "Group 02", "Leader", "Approved"],
    [1, "Waiting", "Leader", "Pending"],
    [2, "Waiting", "Member", "Pending"],
    [1, "No group", null, null],
  ]);
  expect(JSON.stringify([byStudent, byGroup])).not.toMatch(/@example|0100000/);
  if (process.env.KEEP_EXPORT) (await import("node:fs")).writeFileSync(process.env.KEEP_EXPORT, data);
});
