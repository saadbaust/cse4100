import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { people } from "../support/invented";
import { makeXlsx } from "../support/xlsx";
import { connectDrive, signIn } from "./sign-in";

test.describe.configure({ mode: "serial" });

let owner: Page;
let teacher: Page;
let visitor: Page;
let base: string;
let settings: string;

test.beforeAll(async ({ browser, baseURL }) => {
  owner = await (await browser.newContext({ baseURL, viewport: { width: 360, height: 740 } })).newPage();
  teacher = await (await browser.newContext({ baseURL })).newPage();
  visitor = await (await browser.newContext({ baseURL })).newPage();
  owner.on("dialog", (dialog) => dialog.accept());
  teacher.on("dialog", (dialog) => dialog.accept());
});

const saved = (page: Page) => page.getByText("Saved.", { exact: true });

test("the super admin creates a semester, and mistakes keep the typed text", async () => {
  await signIn(owner, people.owner);
  await expect(owner).toHaveURL("/admin");
  await owner.goto("/admin/semesters");
  await owner.getByLabel("Semester name").fill("Invented Winter");
  await owner.getByLabel("Code").fill("SAMPLE 1234");
  await owner.getByLabel("Registration opens").fill("2031-01-20T09:00");
  await owner.getByLabel("Registration closes").fill("2031-01-10T17:00");
  await owner.getByRole("button", { name: "Create semester" }).click();
  await expect(owner.getByText("Registration must close after it opens.")).toBeVisible();
  await expect(owner.getByLabel("Semester name")).toHaveValue("Invented Winter");
  await owner.getByLabel("Registration opens").fill("2031-01-01T09:00");
  await owner.getByRole("button", { name: "Create semester" }).click();
  await owner.getByRole("link", { name: "Students of Invented Winter" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Students" })).toBeVisible();
  base = new URL(owner.url()).pathname.replace("/students", "");
  settings = base.replace("/admin/s/", "/admin/semesters/");
  expect(base).toBe("/admin/s/invented-winter");
  // Another name gives another address, and the page moves there by itself.
  await owner.goto(settings);
  await owner.getByLabel("Semester name").fill("Invented Summer 2031");
  await owner.getByRole("button", { name: "Save settings" }).click();
  await expect(owner).toHaveURL("/admin/semesters/invented-summer-2031");
  await expect(owner.getByLabel("Semester name")).toHaveValue("Invented Summer 2031");
  await owner.getByLabel("Semester name").fill("Invented Winter");
  await owner.getByRole("button", { name: "Save settings" }).click();
  await expect(owner).toHaveURL(settings);
  await owner.goto(`${base}/students`);
});

test("the student list is uploaded with errors, repeats and unusual columns", async () => {
  await owner.getByRole("link", { name: "Upload a list" }).click();
  const file = owner.getByLabel("Student list");
  await file.setInputFiles({ name: "photo.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("not excel") });
  await owner.getByRole("button", { name: "Read the file" }).click();
  await expect(owner.getByText("not a real Excel file")).toBeVisible();

  const students = Array.from({ length: 60 }, (_, i) => [990001 + i, `Invented Student ${i + 1}`, "A"]);
  const rows = [["Invented list"], ["Matric", "Person", "Group"], ...students, [990001, "Invented Student 1", "A"], ["", "No ID", ""]];
  const buffer = Buffer.from(makeXlsx(rows));
  await file.setInputFiles({ name: "list.xlsx", mimeType: "application/octet-stream", buffer });
  await owner.getByRole("button", { name: "Read the file" }).click();
  await expect(owner.getByText("Choose the columns that hold the student ID and the name.")).toBeVisible();
  await owner.getByLabel("Row with the column titles").selectOption("1");
  await owner.getByLabel("Student ID", { exact: true }).selectOption({ label: "A: Matric" });
  await owner.getByLabel("Name", { exact: true }).selectOption({ label: "B: Person" });
  await owner.getByLabel("Section (optional)").selectOption({ label: "C: Group" });
  await expect(owner.getByText("Row 63: 990001 is repeated.")).toBeVisible();
  await expect(owner.getByText("Row 64: The student ID is missing.")).toBeVisible();
  expect(await owner.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await owner.getByRole("button", { name: "Continue" }).click();
  await expect(owner.getByText("60 new students will be added.")).toBeVisible();
  await owner.getByRole("button", { name: "Add 60" }).click();
  await owner.getByRole("link", { name: "See the student list" }).click();
  await expect(owner.getByText("60 students in this semester.")).toBeVisible();
});

test("the same list again shows what is new and what will be updated, before anything is saved", async () => {
  await owner.goto(`${base}/students/upload`);
  const buffer = Buffer.from(makeXlsx([["ID", "Name", "Section"], [990001, "Invented Student 1", "A"], [990002, "Better Name", "B"], [990061, "Late Student", "A"]]));
  await owner.getByLabel("Student list").setInputFiles({ name: "again.xlsx", mimeType: "application/octet-stream", buffer });
  await owner.getByRole("button", { name: "Read the file" }).click();
  await owner.getByRole("button", { name: "Continue" }).click();
  await expect(owner.getByText("1 student is already saved and will not be touched.")).toBeVisible();
  const row = owner.getByRole("region", { name: "Students that will be updated" }).getByRole("row").last();
  await expect(row).toContainText("Invented Student 2 (A)");
  await expect(row).toContainText("Better Name (B)");
  await owner.getByText("Show the new students").click();
  await expect(owner.getByText("990061 Late Student")).toBeVisible();
  await owner.getByRole("button", { name: "Add 1 and update 1" }).click();
  await expect(owner.getByText("2 students saved.")).toBeVisible();
  await owner.goto(`${base}/students?q=990002`);
  await expect(owner.getByRole("cell", { name: "Better Name" })).toBeVisible();

  await owner.goto(`${base}/students/upload`);
  await owner.getByLabel("Student list").setInputFiles({ name: "again.xlsx", mimeType: "application/octet-stream", buffer });
  await owner.getByRole("button", { name: "Read the file" }).click();
  await owner.getByRole("button", { name: "Continue" }).click();
  await expect(owner.getByText("Everything in this file is already saved.")).toBeVisible();
});

const cardOf = (page: Page, title: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: title }) });

test("a teacher and an admin are added", async () => {
  await owner.goto("/admin/people");
  const card = cardOf(owner, "Add a course teacher");
  await card.getByLabel("Google account email").fill("NEW.teacher@example.test");
  await card.getByLabel("Name").fill("New Teacher");
  await card.getByLabel("Invented Winter").check();
  await card.getByRole("button", { name: "Add teacher" }).click();
  await expect(saved(owner)).toBeVisible();
  await expect(owner.getByRole("cell", { name: "New Teacher", exact: true })).toBeVisible();
  await expect(card.getByLabel("Google account email")).toHaveValue("");

  const access = cardOf(owner, "Admin access");
  await access.getByLabel("Google account email").fill("new.admin@example.test");
  await access.getByLabel("Name").fill("New Admin");
  await access.getByRole("button", { name: "Give access" }).click();
  await expect(access.getByText("new.admin@example.test")).toBeVisible();
});

test("an admin manages people, but not super admins", async ({ browser, baseURL }) => {
  const admin = await (await browser.newContext({ baseURL })).newPage();
  await signIn(admin, { ...people.teacher, sub: "google-admin", email: "new.admin@example.test" });
  await admin.getByRole("link", { name: "Admin settings" }).click();
  await admin.getByRole("link", { name: "People" }).click();
  await expect(admin.getByRole("link", { name: "Edit New Teacher" })).toBeVisible();
  await expect(admin.getByRole("link", { name: `Edit ${people.owner.name}` })).toHaveCount(0);
  await expect(admin.getByLabel("Role").getByRole("option")).toHaveText(["Admin"]);
  await admin.context().close();
});

test("the teacher edits students and chooses to show a phone number", async () => {
  await signIn(teacher, { ...people.teacher, sub: "google-new", email: "new.teacher@example.test" });
  await expect(teacher).toHaveURL("/admin");
  await teacher.goto(`${base}/students`);
  await teacher.getByText("Add one student by hand").click();
  await teacher.getByLabel("Student ID").fill("990001");
  await teacher.getByLabel("Name", { exact: true }).fill("Someone Else");
  await teacher.getByRole("button", { name: "Add student" }).click();
  await expect(teacher.getByText("This student ID is already in the list.")).toBeVisible();
  await teacher.getByLabel("Student ID").fill("990999");
  await teacher.getByRole("button", { name: "Add student" }).click();
  await expect(saved(teacher)).toBeVisible();

  await teacher.getByLabel("Search by ID, name or company").fill("someone");
  await teacher.getByRole("button", { name: "Show" }).click();
  await teacher.getByRole("link", { name: "Edit 990999" }).click();
  await teacher.getByLabel("Name", { exact: true }).fill("Corrected Name");
  await teacher.getByRole("button", { name: "Save student" }).click();
  await expect(teacher.getByRole("cell", { name: "Corrected Name" })).toBeVisible();
  await teacher.getByRole("link", { name: "Edit 990999" }).click();
  await teacher.getByRole("button", { name: "Remove this student" }).click();
  await expect(teacher.getByText("61 students in this semester.")).toBeVisible();

  await teacher.goto("/admin/contact");
  await teacher.getByLabel("Designation (optional)").fill("Lecturer");
  await teacher.getByLabel("Phone (optional)").fill("+880 1000 000000");
  await teacher.getByRole("button", { name: "Save details" }).click();
  await expect(saved(teacher)).toBeVisible();
  await signIn(visitor, people.student);
  await expect(visitor).toHaveURL("/register");
  await expect(visitor.getByRole("link", { name: "new.teacher@example.test" })).toBeVisible();
  await expect(visitor.getByText("1000 000000")).toHaveCount(0);
  await teacher.getByLabel("Show my phone number").check();
  await teacher.getByRole("button", { name: "Save details" }).click();
  await expect(async () => {
    await visitor.reload();
    await expect(visitor.getByRole("link", { name: "+880 1000 000000" })).toBeVisible({ timeout: 500 });
  }).toPass();
});

test("app details, pictures and dates appear on the home page", async ({ request }) => {
  await owner.goto("/admin/settings");
  await owner.getByLabel("App title").fill("Invented Training");
  await owner.getByLabel("Department name").fill("Invented Department");
  await owner.getByRole("button", { name: "Save details" }).click();
  await expect(owner.getByRole("banner").getByText("Invented Department")).toBeVisible();

  await owner.getByLabel("New logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
  await owner.getByRole("button", { name: "Save logo" }).click();
  await expect(owner.getByText("not a picture that can be used")).toBeVisible();
  const picture = await sharp({ create: { width: 1200, height: 300, channels: 3, background: "#0a7a3b" } }).png().toBuffer();
  await owner.getByLabel("New banner").setInputFiles({ name: "banner.png", mimeType: "image/png", buffer: picture });
  await owner.getByRole("button", { name: "Save banner" }).click();
  await expect(owner.getByAltText("Current banner")).toHaveAttribute("src", /^\/api\/assets\//);

  await owner.goto(`${settings}`);
  await owner.getByLabel("What happens").fill("Presentation day");
  await owner.getByLabel("Date and time").fill("2031-02-01T10:00");
  await owner.getByRole("button", { name: "Add date" }).click();
  await expect(owner.getByText("1 Feb 2031, 10:00 am")).toBeVisible();

  await visitor.reload();
  await expect(visitor.getByText("Presentation day")).toBeVisible();
  await visitor.getByRole("button", { name: "Sign out" }).click();
  await expect(visitor.getByRole("heading", { level: 1, name: "Invented Training" })).toBeVisible();
  await expect(visitor.getByText("Registration is not open yet")).toBeVisible();
  await expect(visitor.getByText("Opens: 1 Jan 2031, 9:00 am")).toBeVisible();
  const banner = visitor.locator('main img[src^="/api/assets/"]');
  expect(await banner.evaluate((image: HTMLImageElement) => image.naturalWidth / image.naturalHeight)).toBe(4);
  const box = (await banner.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
  await expect(visitor.getByRole("button", { name: "Sign in with Google" })).toBeInViewport();
  const response = await request.get((await banner.getAttribute("src"))!);
  expect(response.headers()["cache-control"]).toContain("immutable");
  expect((await request.get("/api/assets/33333333-3333-4333-8333-333333333333")).status()).toBe(404);
});

test("Google Drive is connected, tested and used for a direct upload", async ({ request }) => {
  await connectDrive(owner, 4106, "");
  await expect(owner.getByText("the permission was not given")).toBeVisible();
  await connectDrive(owner, 4106, "drive-not-ticked");
  await expect(owner.getByText("The box for Google Drive was not ticked")).toBeVisible();
  await connectDrive(owner, 4106);
  await expect(owner.getByText("Google Drive is connected.")).toBeVisible();
  await expect(owner.getByText("drive@example.test")).toBeVisible();

  await owner.getByRole("button", { name: "Test the connection" }).click();
  await expect(owner.getByText("Google Drive works.")).toBeVisible();

  const picture = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#0a7a3b" } }).png().toBuffer();
  const upload = async (name: string, mimeType: string, buffer: Buffer) => {
    await owner.getByLabel("Test file").setInputFiles({ name, mimeType, buffer });
    await owner.getByRole("button", { name: "Upload", exact: true }).click();
  };
  await upload("renamed.png", "image/png", Buffer.from("MZ this is a program"));
  await expect(owner.getByText("This is not a real PNG file.")).toBeVisible();
  await upload("program.exe", "application/octet-stream", Buffer.from("MZ"));
  await expect(owner.getByText("Please choose a PDF, JPG or PNG file.")).toBeVisible();

  const slow = "https://www.googleapis.com/upload/**";
  await owner.context().route(slow, () => undefined);
  await upload("cancelled.png", "image/png", picture);
  await owner.getByRole("button", { name: "Cancel" }).click();
  await expect(owner.getByText("The upload was cancelled.")).toBeVisible();
  await owner.context().unroute(slow);

  await owner.context().route(slow, (route) => route.abort("connectionreset"));
  await upload("interrupted.png", "image/png", picture);
  await expect(owner.getByText("The file did not arrive completely.")).toBeVisible();
  await owner.context().unroute(slow);

  await upload("My: photo.png", "image/png", picture);
  await expect(owner.getByText("The file was uploaded and checked.")).toBeVisible();

  const address = (await owner.getByRole("link", { name: "My photo.png" }).getAttribute("href"))!;
  const seen = await owner.request.get(address);
  expect(seen.headers()).toMatchObject({ "content-type": "image/png", "cache-control": "private, no-store" });
  expect((await seen.body()).equals(picture)).toBe(true);
  expect((await request.get(address)).status()).toBe(404);
  expect((await teacher.request.get(address)).status()).toBe(404);
  await owner.getByRole("button", { name: "Delete" }).click();
  await expect(owner.getByRole("link", { name: "My photo.png" })).toHaveCount(0);
  expect((await owner.request.get(address)).status()).toBe(404);
});

test("one press saves a backup, and nothing happens before that", async () => {
  await owner.goto("/admin/backup");
  await expect(owner.getByText("No backup yet")).toBeVisible();
  await owner.getByRole("button", { name: "Back up now" }).click();
  await expect(owner.getByText(/^Saved in Google Drive as “Invented Winter - .*\.xlsx”\.$/)).toBeVisible();
  await expect(owner.getByText(/^Last backup: /)).toBeVisible();
  await teacher.goto("/admin/backup");
  await expect(teacher.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("nobody can finish a Drive connection that they did not start", async () => {
  await owner.goto("/api/google/callback?code=drive-code&state=invented");
  await expect(owner.getByText("it was started in another browser")).toBeVisible();
  await teacher.goto("/api/google/callback?code=drive-code&state=invented");
  await expect(teacher).toHaveURL("/admin");
});

test("the manual switch opens registration", async () => {
  await owner.goto(`${settings}`);
  await owner.getByLabel("Registration", { exact: true }).selectOption("open");
  await owner.getByRole("button", { name: "Save settings" }).click();
  await expect(saved(owner)).toBeVisible();
  await visitor.goto("/");
  await expect(visitor.getByText("Registration is open", { exact: true })).toBeVisible();
  await expect(visitor.getByText("Closes: 10 Jan 2031, 5:00 pm")).toBeVisible();
});

test("new Google values must be accepted by Google", async () => {
  await owner.goto("/admin/settings");
  await owner.getByText("Change the Google values").click();
  await owner.getByLabel("Client ID").fill("987654321-wrong.apps.googleusercontent.com");
  await owner.getByLabel("Client Secret").fill("wrong-wrong-wrong-wrong");
  await owner.getByRole("button", { name: "Test and save" }).click();
  await expect(owner.getByText("Google does not accept this Client ID")).toBeVisible();
});

test("a removed teacher loses access at once, and the last super admin stays", async () => {
  await teacher.goto(`${base}/students`);
  await expect(teacher.getByRole("heading", { level: 1, name: "Students" })).toBeVisible();
  await owner.goto("/admin/people");
  await owner.getByRole("link", { name: "Edit New Teacher" }).click();
  await owner.getByRole("button", { name: "Remove this person" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
  await expect(owner.getByText("New Teacher")).toHaveCount(0);

  // The page is still open on the teacher's screen: sending its form must not work either.
  await teacher.getByText("Add one student by hand").click();
  await teacher.getByLabel("Student ID").fill("995555");
  await teacher.getByLabel("Name", { exact: true }).fill("Not Allowed");
  await teacher.getByRole("button", { name: "Add student" }).click();
  await expect(teacher.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await owner.goto(`${base}/students?q=995555`);
  await expect(owner.getByText("No student found")).toBeVisible();

  await owner.goto("/admin/people");
  await owner.getByRole("link", { name: `Edit ${people.owner.name}` }).click();
  await owner.getByRole("button", { name: "Remove this person" }).click();
  await expect(owner.getByText("This is the last super admin.")).toBeVisible();
});

test("a locked semester can be searched but not changed, unlocked and finally deleted", async () => {
  await owner.goto("/admin/semesters");
  await expect(owner.getByText("Delete this semester")).toHaveCount(0);
  await owner.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(owner.getByText("Locked", { exact: true })).toBeVisible();
  await owner.goto(settings);
  await expect(owner.getByRole("button", { name: /save|add date|assign|remove/i })).toHaveCount(0);
  await owner.goto(`${base}/students?q=990001`);
  await expect(owner.getByText("This semester is locked.")).toBeVisible();
  await expect(owner.getByRole("cell", { name: "990001" })).toBeVisible();
  await expect(owner.getByRole("link", { name: /upload|edit/i })).toHaveCount(0);
  await owner.goto(`${base}/students/upload`);
  await expect(owner.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await owner.goto("/admin/semesters");
  await owner.getByRole("button", { name: "Unlock" }).click();
  await owner.getByRole("button", { name: "Lock", exact: true }).click();
  await owner.getByText("Delete this semester").click();
  await owner.getByLabel("Type the name to confirm").fill("Something else");
  await owner.getByRole("button", { name: "Delete for ever" }).click();
  await expect(owner.getByText("Type the name exactly")).toBeVisible();
  await owner.getByLabel("Type the name to confirm").fill("Invented Winter");
  await owner.getByRole("button", { name: "Delete for ever" }).click();
  await expect(owner.getByRole("heading", { name: "Invented Winter" })).toHaveCount(0);
  await owner.goto(base);
  await expect(owner.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
