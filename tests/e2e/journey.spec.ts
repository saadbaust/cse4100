import { readFile } from "node:fs/promises";
// The whole way of a team without a break, as in section 14 of docs/SPEC.md.
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { readWord } from "../support/docx";
import { people, semesters } from "../support/invented";
import { noProblems } from "./no-problems";
import { actAs, connectDrive, passUploads, signIn } from "./sign-in";

test.describe.configure({ mode: "serial" });

let owner: Page;
let teacher: Page;
let leader: Page;
let solo: Page;
const zips = { database: "", files: "" };
let photo: { name: string; mimeType: string; buffer: Buffer };
const baseURL = "http://localhost:3109";
const phone = async (browser: Browser) => (await browser.newContext({ baseURL, viewport: { width: 360, height: 740 } })).newPage();
const semester = `/admin/s/${semesters.assigned.id}`;
const LONG = "X".repeat(120);

test.beforeAll(async ({ browser }) => {
  [owner, teacher, leader, solo] = [await phone(browser), await phone(browser), await phone(browser), await phone(browser)];
  photo = { name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: await sharp({ create: { width: 90, height: 60, channels: 3, background: "#0a7a3b" } }).jpeg().toBuffer() };
  for (const page of [owner, teacher, leader]) page.on("dialog", (dialog) => dialog.accept());
  await Promise.all([passUploads(leader, 4109), passUploads(solo, 4109)]);
  await signIn(owner, people.owner);
  await expect(owner).toHaveURL("/admin");
  await signIn(teacher, people.teacher);
  await expect(teacher).toHaveURL("/admin");
});

const openTeam = async (page: Page, id: string) => {
  await page.goto(`${semester}/teams`);
  await page.getByRole("link", { name: new RegExp(`^${id}`) }).click();
  await expect(page.getByRole("heading", { name: "Private notes" })).toBeVisible();
};
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

async function approve(id: string) {
  await openTeam(teacher, id);
  await teacher.getByLabel("The ID card matches").check();
  await teacher.getByLabel("The class group has no objection").check();
  // A double click must do one thing only.
  await teacher.getByRole("button", { name: "Approve this team" }).dblclick();
  await expect(teacher.getByRole("heading", { level: 1, name: /^Group / })).toBeVisible();
}

test("a team of four registers, with names as difficult as they can be", async () => {
  await signIn(leader, people.student);
  await leader.getByLabel("Course code").fill("sample1234");
  await press(leader, "Continue");
  const choose = async (field: string, id: string) => {
    await leader.getByRole("combobox", { name: field }).fill(id);
    await leader.getByRole("option", { name: id }).click();
  };
  await choose("Your own student ID", "990101");
  for (const id of ["990102", "990103", "990104"]) await choose("Other members", id);
  await expect(leader.getByText(`<b>Bold</b> & "Quoted" {{group}}`)).toBeVisible();
  await noProblems(leader);
  const values = {
    "Your phone number": "+880 1000 000000", "Company name": `Company ${LONG}`, "Company address": "Invented Road 1", "Name of the HR officer or responsible person": "O'Contact রহিম",
    "Job title of this person": "HR Manager", "Email address of the company": "hr@example.test", "Phone number of the company": "01000000000", "Work that your team will do there": "Web", "Start date": "2031-01-10", "End date": "2031-02-10",
  };
  for (const [label, value] of Object.entries(values)) await leader.getByLabel(label, { exact: true }).fill(value);
  await leader.getByLabel("Photo of your own student ID card").setInputFiles(photo);
  await leader.getByRole("button", { name: "Send registration" }).dblclick();
  await expect(leader.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
  await noProblems(leader);
});

test("a student who goes alone registers with the keyboard only", async () => {
  /** Presses Tab until the wanted field has the focus, as a person without a mouse does. */
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 60; i++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await solo.keyboard.press("Tab");
    }
    throw new Error("This field can't be reached with the keyboard.");
  };
  const type = async (label: string, text: string) => {
    await tabTo(solo.getByLabel(label, { exact: true }).and(solo.locator("input")));
    await solo.keyboard.type(text);
  };
  await actAs(solo, { ...people.student, sub: "solo", email: "solo@example.test" });
  await solo.goto("/");
  await tabTo(solo.getByRole("button", { name: "Sign in with Google" }));
  await solo.keyboard.press("Enter");
  await expect(solo.getByLabel("Course code")).toBeVisible();
  await type("Course code", semesters.assigned.code);
  await solo.keyboard.press("Enter");
  await expect(solo.getByText("1. Your team")).toBeVisible();
  await type("Your own student ID", "990110");
  await expect(solo.getByRole("option", { name: "990110" })).toBeVisible();
  await solo.keyboard.press("ArrowDown");
  await solo.keyboard.press("Enter");
  await expect(solo.getByText("You (team leader)")).toBeVisible();
  await type("Your phone number", "01000000000");
  const card = solo.getByLabel("Photo of your own student ID card");
  await tabTo(card);
  await card.setInputFiles(photo);
  for (const [label, text] of Object.entries({
    "Company name": "Solo Company", "Company address": "Road 2", "Name of the HR officer or responsible person": "Contact", "Job title of this person": "HR", "Email address of the company": "hr@example.test", "Phone number of the company": "01000000000", "Work that your team will do there": "Web",
  })) await type(label, text);
  // A date field takes the month, the day and the year one after the other.
  await type("Start date", "01102031");
  await type("End date", "02102031");
  await tabTo(solo.getByRole("button", { name: "Send registration" }));
  await solo.keyboard.press("Enter");
  await expect(solo.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
});

test("a teacher approves both, writes to the companies and prints", async () => {
  await approve("990101");
  await expect(teacher.getByText("Group 01").first()).toBeVisible();
  await noProblems(teacher);
  await approve("990110");
  await expect(teacher.getByRole("heading", { level: 1, name: "Group 02" })).toBeVisible();

  await owner.goto("/admin/settings");
  await owner.getByLabel("Name of the Head").fill("Dr. Invented Head");
  await owner.getByLabel("Designation of the Head").fill("Professor");
  await press(owner, "Save Head");
  await expect(owner.getByText("Saved.")).toBeVisible();
  // The letter can't be printed before the teacher has a designation.
  await teacher.goto("/admin/contact");
  await teacher.getByLabel("Designation").fill("Lecturer");
  await teacher.getByRole("button", { name: /^Save/ }).click();
  await expect(teacher.getByText("Saved.")).toBeVisible();

  for (const [id, group] of [["990101", "Group 01"], ["990110", "Group 02"]] as const) {
    await openTeam(teacher, id);
    await teacher.getByRole("button", { name: `Send email for ${group}` }).click();
    const popup = teacher.getByRole("dialog");
    await noProblems(teacher);
    await teacher.context().route("https://mail.google.com/**", (route) => route.fulfill({ body: "Gmail" }));
    const tab = teacher.context().waitForEvent("page");
    await popup.getByRole("link", { name: "Open in Gmail" }).click();
    await (await tab).close();
    await popup.getByRole("button", { name: "Yes, mark as emailed" }).dblclick();
    await press(teacher, "The company confirmed");
    const letter = await teacher.request.get(`/api/forms/${semesters.assigned.id}/letter?team=${teacher.url().split("/").pop()}`);
    const text = readWord(await letter.body()).join("\n");
    if (id === "990101") expect(text).toContain(`&lt;b&gt;Bold&lt;/b&gt; &amp; "Quoted" {{group}} (ID 990104)`);
    await press(teacher, "Documents are ready");
    await press(teacher, "The team collected them");
    await expect(teacher.getByRole("button", { name: "Not collected yet" })).toBeVisible();
  }
});

test("both teams see green ticks and hand in everything", async () => {
  const slides = Buffer.from(zipSync({ "[Content_Types].xml": new Uint8Array(3), "ppt/presentation.xml": new Uint8Array(3) }));
  for (const [page, group] of [[leader, "Group 01"], [solo, "Group 02"]] as const) {
    await page.goto("/team");
    for (const word of ["Approved", "Sent", "Ready"]) await expect(page.getByText(word, { exact: true })).toBeVisible();
    await expect(page.getByText("Missing", { exact: true })).toHaveCount(3);
    const fields = page.locator('input[type="file"]');
    await fields.nth(0).setInputFiles([photo, photo, photo]);
    await page.getByRole("button", { name: "Upload Group photos" }).click();
    await expect(page.getByRole("link", { name: `${group} - Photo 3.jpg` })).toBeVisible();
    await fields.nth(1).setInputFiles({ name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
    await page.getByRole("button", { name: "Upload Signed marking" }).click();
    await expect(page.getByRole("link", { name: `${group} - Signed marking.pdf` })).toBeVisible();
    // Some phones don't say what kind of file it is.
    await fields.nth(2).setInputFiles({ name: "Final FINAL.pptx", mimeType: "", buffer: slides });
    await page.getByRole("button", { name: "Upload Presentation" }).click();
    await expect(page.getByRole("link", { name: `${group} - Presentation.pptx` })).toBeVisible();
    await expect(page.getByText("Missing", { exact: true })).toHaveCount(0);
    await noProblems(page);
  }
  await teacher.goto(`${semester}/teams`);
  await expect(teacher.getByText("3/3")).toHaveCount(2);
  await noProblems(teacher);
  for (const path of ["", "/students", "/emails"]) {
    await teacher.goto(semester + path);
    await noProblems(teacher);
  }
  await owner.goto(`${semester}/companies`);
  await noProblems(owner);
});

test("a leader reaches nothing of another team or of the teachers", async () => {
  const own = (await solo.getByRole("link", { name: "Group 02 - Signed marking.pdf" }).getAttribute("href"))!;
  const other = (await leader.getByRole("link", { name: "Group 01 - Signed marking.pdf" }).getAttribute("href"))!;
  expect((await solo.request.get(own)).status()).toBe(200);
  expect((await solo.request.get(other)).status()).toBe(404);
  await openTeam(teacher, "990101");
  const page = await solo.request.get(new URL(teacher.url()).pathname);
  expect(await page.text()).not.toContain("O'Contact");
  await solo.goto(`${semester}/emails`);
  await expect(solo.getByRole("heading", { name: "Page not found" })).toBeVisible();
  const card = (await teacher.getByRole("link", { name: /ID card/ }).getAttribute("href"))!;
  expect((await teacher.request.get(card)).status()).toBe(200);
  expect((await leader.request.get(card)).status()).toBe(404);
});

test("the semester is locked, and everybody can only read it", async () => {
  await owner.goto("/admin/semesters");
  await owner.locator("li, section").filter({ hasText: semesters.assigned.name }).getByRole("button", { name: "Lock", exact: true }).first().click();
  await expect(owner.getByText("Locked", { exact: true })).toBeVisible();
  // The page of the leader was still open.
  await leader.getByRole("button", { name: "Remove Group 01 - Photo 1.jpg" }).click();
  await expect(leader.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible();
  await teacher.goto(`${semester}/teams`);
  await expect(teacher.getByText("This semester is locked.")).toBeVisible();
  await expect(teacher.getByText("3/3")).toHaveCount(2);
  await teacher.goto(`${semester}/emails`);
  await expect(teacher.getByRole("button", { name: /Save text|Send/ })).toHaveCount(0);
  await noProblems(teacher);
});

test("a super admin downloads the database and all files, and nobody else can", async () => {
  await owner.goto("/admin/backup");
  await noProblems(owner);
  const database = owner.waitForEvent("download");
  await owner.getByRole("link", { name: "Download the database" }).click();
  expect((await database).suggestedFilename()).toMatch(/^[^\s_]+-Database-\d{4}-\d\d-\d\d\.zip$/);
  zips.database = (await (await database).path())!;
  const inside = unzipSync(await readFile(zips.database));
  expect(Object.keys(inside)).toEqual(["database.json", "database.sql", "READ ME.txt"]);
  expect(strFromU8(inside["database.sql"]!)).toContain("O'Contact".replace("'", "''"));

  // One file breaks off the first time. It is fetched again.
  let broken = false;
  await owner.route("**/api/files/*", async (route) => {
    if (broken) return route.continue();
    broken = true;
    await route.fulfill({ status: 200, body: "half" });
  });
  const all = owner.waitForEvent("download");
  await owner.getByRole("button", { name: "Download all files", exact: true }).click();
  const download = await all;
  expect(download.suggestedFilename()).toMatch(/^[^\s_]+-Files-\d{4}-\d\d-\d\d\.zip$/);
  zips.files = (await download.path())!;
  const zip = unzipSync(await readFile(zips.files));
  await expect(owner.getByText("in one zip file.")).toBeVisible();
  await expect(owner.getByText("Not saved:")).toHaveCount(0);
  expect(broken).toBe(true);
  const { files, failed } = JSON.parse(strFromU8(zip["files.json"]!)) as { files: { id: string; path: string; size: number }[]; failed: unknown[] };
  expect(failed).toEqual([]);
  expect(files.length).toBeGreaterThan(6);
  expect(Object.keys(zip)).toHaveLength(files.length + 1);
  expect(files.map(({ path }) => path.split("/").pop())).toEqual(expect.arrayContaining(["Group 01 - Signed marking.pdf", "Group 02 - Signed marking.pdf"]));
  for (const { id, path, size } of files) {
    expect(zip[path]!.length, path).toBe(size);
    expect((await (await owner.request.get(`/api/files/${id}`)).body()).equals(Buffer.from(zip[path]!)), path).toBe(true);
  }
  await owner.unrouteAll();
  await owner.reload();
  await expect(owner.getByText(/^Last download:/)).toHaveCount(2);
  await noProblems(owner);

  for (const page of [teacher, leader]) {
    for (const path of ["/api/export/database", "/api/export/files"]) expect((await page.request.get(path)).status(), path).toBe(404);
  }
  // A super admin who looks at the app as an admin does not have it either.
  await owner.getByRole("button", { name: "Admin", exact: true }).click();
  await expect(owner.getByRole("heading", { name: "Download everything" })).toHaveCount(0);
  expect((await owner.request.get("/api/export/database")).status()).toBe(404);
});

test("a new app on another hosting gets everything back from the two zip files", async ({ browser }) => {
  const moved = await (await browser.newContext({ baseURL: "http://localhost:3110", viewport: { width: 1000, height: 800 } })).newPage();
  moved.on("dialog", (dialog) => dialog.accept());
  const zip = async (path: string) => ({ name: "Backup.zip", mimeType: "application/zip", buffer: await readFile(path) });
  await signIn(moved, people.owner);
  await moved.getByRole("link", { name: "Restore a backup" }).click();
  await expect(moved.getByText("First restore the database.")).toBeVisible();
  await connectDrive(moved, 4110);
  await expect(moved.getByText("drive@example.test").first()).toBeVisible();

  await moved.goto("/admin/backup");
  const database = moved.getByLabel("Zip file from “Download the database”");
  await database.setInputFiles(await zip(zips.files));
  await moved.getByRole("button", { name: "Restore the database" }).click();
  await expect(moved.getByText("This is not the zip of the database.")).toBeVisible();
  await database.setInputFiles(await zip(zips.database));
  await moved.getByRole("button", { name: "Restore the database" }).click();
  await expect(moved.getByRole("alertdialog", { name: "Everything in this app will be replaced!" })).toContainText("0 semesters, 0 students, 0 teams");
  // Somebody makes a semester while this page is open. The page does not know about it, so nothing may be replaced.
  const other = await moved.context().newPage();
  await other.goto("/admin/semesters");
  await other.getByLabel("Semester name").fill("Made meanwhile");
  await other.getByLabel("Code").fill("SAMPLE 9");
  await other.getByRole("button", { name: "Create semester" }).click();
  await expect(other.getByText("Made meanwhile").first()).toBeVisible();
  await moved.getByRole("button", { name: "Yes, replace everything" }).click({ timeout: 15_000 });
  await expect(moved.getByText("This app has a semester now, so nothing was changed.")).toBeVisible();
  await moved.reload();
  await database.setInputFiles(await zip(zips.database));
  await moved.getByRole("button", { name: "Restore the database" }).click();
  await expect(moved.getByRole("alertdialog")).toContainText("1 semester, 0 students, 0 teams");
  await moved.getByRole("button", { name: "Yes, replace everything" }).click({ timeout: 15_000 });
  await expect(moved.getByText("The database is back, and everyone is signed out.")).toBeVisible();
  await moved.getByRole("button", { name: "Sign in again" }).click();
  await expect(moved.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await signIn(moved, people.owner);
  // Not faster than the sign-in.
  await moved.waitForURL("**/admin");
  await moved.goto(`${semester}/teams`);
  await expect(moved.getByText("3/3")).toHaveCount(2);
  await expect(moved.getByText("This semester is locked.")).toBeVisible();

  await moved.goto("/admin/backup");
  const files = moved.getByLabel("All zip files from “Download all files”");
  await files.setInputFiles(await zip(zips.files));
  await moved.getByRole("button", { name: "Restore the files" }).click();
  await expect(moved.getByText(/^\d+ files put back\. 0 files already in the Google Drive\.$/)).toBeVisible({ timeout: 30_000 });
  await moved.getByRole("button", { name: "Restore the files" }).click();
  await expect(moved.getByText(/^0 files put back\. \d+ files already in the Google Drive\.$/)).toBeVisible({ timeout: 30_000 });

  // Every file is the same as in the old app.
  const { files: list } = JSON.parse(strFromU8(unzipSync(await readFile(zips.files))["files.json"]!)) as { files: { id: string }[] };
  for (const { id } of list) {
    const [old, now] = await Promise.all([owner, moved].map(async (page) => (await page.request.get(`/api/files/${id}`)).body()));
    expect(now!.length).toBeGreaterThan(0);
    expect(now!.equals(old!), id).toBe(true);
  }
  // The lock came along. Without it, a leader finds the own team in the new app.
  await moved.goto("/admin/semesters");
  await moved.locator("li, section").filter({ hasText: semesters.assigned.name }).getByRole("button", { name: "Unlock", exact: true }).first().click();
  await expect(moved.getByText("Locked", { exact: true })).toHaveCount(0);
  const again = await (await browser.newContext({ baseURL: "http://localhost:3110", viewport: { width: 360, height: 740 } })).newPage();
  await signIn(again, people.student);
  await expect(again.getByRole("heading", { level: 1, name: "Group 01" })).toBeVisible();
  await expect(again.getByRole("link", { name: "Group 01 - Signed marking.pdf" })).toBeVisible();
  await moved.goto("/admin/backup");
  await moved.setViewportSize({ width: 360, height: 740 });
  await noProblems(moved);
});

test("going back to a backup needs a wait of ten seconds and a confirmation, and saves the current state first", async () => {
  // A change after the backup.
  await owner.goto("/admin/settings");
  await owner.getByRole("button", { name: "Super admin", exact: true }).click();
  await expect(owner.getByRole("button", { name: "Super admin", exact: true })).toHaveAttribute("aria-pressed", "true");
  await owner.goto("/admin/people");
  await expect(owner.getByText("Added Later")).toHaveCount(0);
  const add = owner.locator("section").filter({ has: owner.getByRole("heading", { name: "Add a course teacher" }) });
  await add.getByLabel("Name").fill("Added Later");
  await add.getByLabel("Google account email").fill("later@example.test");
  await add.getByRole("button", { name: "Add teacher" }).click();
  await expect(owner.getByRole("cell", { name: "Added Later", exact: true })).toBeVisible();

  await owner.goto("/admin/backup");
  const choose = async () => {
    await owner.getByLabel("Zip file from “Download the database”").setInputFiles({ name: "Backup.zip", mimeType: "application/zip", buffer: await readFile(zips.database) });
    await owner.getByRole("button", { name: "Restore the database" }).click();
  };
  await choose();
  const warning = owner.getByRole("alertdialog", { name: "Everything in this app will be replaced!" });
  await expect(warning).toContainText("2 semesters");
  await expect(warning.getByRole("button", { name: /^Wait \d+ seconds$/ })).toBeDisabled();
  await noProblems(owner);
  await warning.getByRole("button", { name: "Cancel" }).click();
  await expect(warning).toHaveCount(0);

  await choose();
  const start = Date.now();
  const copy = owner.waitForEvent("download", { timeout: 20_000 });
  await warning.getByRole("button", { name: "Yes, replace everything" }).click({ timeout: 15_000 });
  expect(Date.now() - start).toBeGreaterThan(9_000);
  const saved = await copy;
  expect(saved.suggestedFilename()).toMatch(/^[^\s_]+-Before-Restore-\d{4}-\d\d-\d\d\.zip$/);
  expect(strFromU8(unzipSync(await readFile((await saved.path())!))["database.sql"]!)).toContain("Added Later");
  await expect(owner.getByText("The database is back, and everyone is signed out.")).toBeVisible();
  // Everybody is signed out, on every device.
  await owner.getByRole("button", { name: "Sign in again" }).click();
  await expect(owner.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await teacher.goto("/admin");
  await expect(teacher.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  for (const page of [owner, teacher, leader]) expect((await page.request.get("/api/export/database")).status()).toBe(404);
  await signIn(owner, people.owner);
  await owner.waitForURL("**/admin");
  await owner.goto("/admin/people");
  await expect(owner.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
  await expect(owner.getByText("Added Later")).toHaveCount(0);
});
