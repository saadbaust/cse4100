import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { readWord } from "../support/docx";
import { people, semesters } from "../support/invented";
import { noProblems } from "./no-problems";
import { passUploads, signIn } from "./sign-in";

test.describe.configure({ mode: "serial" });

let owner: Page;
let leader: Page;
const baseURL = "http://localhost:3108";
const semester = "/admin/s/invented-winter";
const settings = "/admin/semesters/invented-winter";
const newPage = async (browser: Browser) => (await browser.newContext({ baseURL, viewport: { width: 360, height: 740 } })).newPage();

test.beforeAll(async ({ browser }) => {
  [owner, leader] = [await newPage(browser), await newPage(browser)];
  owner.on("dialog", (dialog) => dialog.accept());
  await signIn(owner, people.owner);
  await expect(owner).toHaveURL("/admin");
  await signIn(leader, { ...people.student, sub: "leader1", email: "leader1@example.test" });
  await expect(leader).toHaveURL("/team");
});

const openTeam = async (own: string) => {
  await owner.goto(`${semester}/teams`);
  await owner.getByRole("link", { name: new RegExp(`^${own}`) }).click();
  await expect(owner.getByRole("heading", { name: "Progress" })).toBeVisible();
};

test("one press records that the company was emailed, and it can be taken back", async () => {
  await openTeam("990102");
  await expect(owner.getByText("opens it in your own Gmail")).toBeVisible();
  await owner.getByRole("button", { name: "Email sent to company" }).dblclick();
  await expect(owner.getByText("Company emailed")).toBeVisible();
  await owner.getByRole("button", { name: "Not emailed yet" }).click();
  await expect(owner.getByRole("button", { name: "Email sent to company" })).toBeVisible();
  await noProblems(owner);
  await openTeam("990101");
  await owner.getByRole("button", { name: "Email sent to company" }).click();
  await expect(owner.getByText("Company emailed")).toBeVisible();
  await leader.goto("/team");
  await expect(leader.getByText("The company was asked.")).toBeVisible();
});

test("the Head and the course teacher are entered in the settings", async () => {
  await owner.goto("/admin/settings");
  await owner.getByLabel("Name of the Head").fill("Dr. Invented Head");
  await owner.getByLabel("Designation of the Head").fill("Professor and Head");
  await owner.getByRole("button", { name: "Save Head" }).click();
  await expect(owner.getByText("Saved.")).toBeVisible();
  await noProblems(owner);
  await owner.goto(`${settings}/forms`);
  await expect(owner.getByText("Dr. Invented Head, Professor and Head")).toBeVisible();
  await expect(owner.getByText("Invented Teacher", { exact: true })).toBeVisible();
  await owner.getByRole("link", { name: "Add teachers or change a designation" }).click();
  const card = owner.locator("section").filter({ has: owner.getByRole("heading", { name: "Add a course teacher" }) });
  await card.getByLabel("Name").fill("Invented Signer");
  await card.getByLabel("Designation").fill("Lecturer");
  await card.getByLabel("Google account email").fill("signer@example.test");
  await card.getByRole("button", { name: "Add teacher" }).click();
  await expect(owner.getByRole("cell", { name: "Invented Signer", exact: true })).toBeVisible();
  await owner.goto(`${settings}/forms`);
  await owner.getByLabel("Course teacher who signs").selectOption("Invented Signer, Lecturer");
  await owner.getByRole("button", { name: "Save course teacher" }).click();
  await expect(owner.locator("dd").filter({ hasText: "Invented Signer, Lecturer" })).toBeVisible();
});

test("a large text field can't be changed before the page works, so no typed text is lost", async ({ browser }) => {
  const context = await browser.newContext({ baseURL, storageState: await owner.context().storageState(), javaScriptEnabled: false });
  const slow = await context.newPage();
  await slow.goto(`${semester}/teams/${(await openTeam("990101"), owner.url().split("/").pop())}`);
  await expect(slow.locator("textarea").first()).toHaveAttribute("readonly", "");
  await context.close();
  await expect(owner.locator("textarea").first()).not.toHaveAttribute("readonly");
});

test("the forms of the app are filled in for each team, and nothing has to be uploaded", async () => {
  await owner.goto(`${settings}/forms`);
  await expect(owner.locator('input[type="file"]')).toHaveCount(0);
  const [empty] = await Promise.all([owner.waitForEvent("download"), owner.getByRole("link", { name: "Mark sheet" }).click()]);
  expect(empty.suggestedFilename()).toBe("2-Mark-Sheet.docx");
  await noProblems(owner);

  await openTeam("990101");
  const download = async (name: string) => {
    const [file] = await Promise.all([owner.waitForEvent("download"), owner.getByRole("link", { name: `Word of ${name}` }).click()]);
    return { name: file.suggestedFilename(), text: readWord(readFileSync(await file.path())).filter(Boolean) };
  };
  const letter = await download("Application letter");
  expect(letter.name).toBe("Group 01 - Application letter.docx");
  for (const text of ["Saved Invented Company", "I recommend Invented Member 1 (ID 990101), Invented Member 11 (ID 990111) for", "Invented Signer", "Dr. Invented Head"]) expect(letter.text.join("\n")).toContain(text);
  const marks = await download("Mark sheets, one for each student");
  expect(marks.name).toBe("Group 01 - Mark sheet.docx");
  expect(marks.text.filter((line) => line.startsWith("Student ID:"))).toEqual(["Student ID: 990101", "Student ID: 990111"]);
  expect(marks.text).toContain("Semester: Invented Winter");
  expect((await download("Rubrics page")).name).toBe("3-Rubrics-Page.docx");
});

test("the forms of all groups come in one file, also as PDF", async () => {
  await owner.goto(`${semester}/teams`);
  await noProblems(owner);
  const card = owner.locator("section").filter({ has: owner.getByRole("heading", { name: "Print for all approved groups" }) });
  const download = async (name: string) => {
    const [file] = await Promise.all([owner.waitForEvent("download"), card.getByRole("link", { name }).click()]);
    return { name: file.suggestedFilename(), data: readFileSync(await file.path()) };
  };
  const word = await download("Word of Mark sheets, one for each student");
  expect(readWord(word.data).filter((line) => line.startsWith("Student Name:"))).toHaveLength(4);
  const pdf = await download("PDF of Application letter");
  expect(pdf.name).toBe("All groups - Application letter.pdf");
  expect(pdf.data.toString()).toMatch(/^%PDF/);
  await openTeam("990101");
});

test("the steps follow, and the leader sees when the documents are ready", async () => {
  await owner.getByRole("button", { name: "The company confirmed" }).click();
  await owner.getByRole("button", { name: "Documents are ready" }).click();
  await expect(owner.getByRole("button", { name: "The team collected them" })).toBeVisible();
  await leader.goto("/team");
  await expect(leader.getByText("Collect your documents.")).toBeVisible();
  await noProblems(leader);
  await owner.reload();
  await expect(owner.getByText("already emailed about this team")).toBeVisible();
  await noProblems(owner);
});

test("the leader sees boxes with ticks and warnings, and hands in the files", async () => {
  await passUploads(leader, 4108);
  await leader.goto("/team");
  for (const name of ["Team", "Company", "Members", "Progress", "After the visit"]) await expect(leader.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(leader.getByText("submit the hard copy to Invented Signer and be prepared for the presentation")).toBeVisible();
  const item = (title: string) => leader.getByRole("listitem").filter({ has: leader.getByRole("heading", { name: title }) });
  await expect(item("Group photos")).toContainText("Missing");
  await noProblems(leader);

  const picture = (n: number) => ({ name: `IMG_${n}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, n]) });
  const photos = item("Group photos").locator('input[type="file"]');
  await photos.setInputFiles([1, 2, 3, 4, 5, 6].map(picture));
  await expect(leader.getByText("Please choose at most 5 files.")).toBeVisible();
  await photos.setInputFiles([1, 2].map(picture));
  await expect(leader.getByText("2 files", { exact: true })).toBeVisible();
  await leader.getByRole("button", { name: "Upload Group photos" }).click();
  await expect(leader.getByText("2 files were saved.")).toBeVisible();
  await expect(leader.getByRole("link", { name: "Group 01 - Photo 2.jpg" })).toBeVisible();
  await expect(item("Group photos")).toContainText("Done");

  const marking = item("Signed marking").locator('input[type="file"]');
  await marking.setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
  await leader.getByRole("button", { name: "Upload Signed marking" }).click();
  await expect(leader.getByText("This is not a real PDF file.")).toBeVisible();
  await marking.setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 signed") });
  await leader.getByRole("button", { name: "Upload Signed marking" }).click();
  await expect(leader.getByRole("link", { name: "Group 01 - Signed marking.pdf" })).toBeVisible();
  await expect(item("Presentation")).toContainText("Missing");

  leader.once("dialog", (dialog) => dialog.accept());
  await leader.getByRole("button", { name: "Remove Group 01 - Photo 1.jpg" }).click();
  await expect(leader.getByRole("link", { name: "Group 01 - Photo 1.jpg" })).toHaveCount(0);
  await noProblems(leader);

  const file = (await leader.getByRole("link", { name: "Group 01 - Signed marking.pdf" }).getAttribute("href"))!;
  expect((await leader.request.get(file)).headers()["content-disposition"]).toContain("inline");
  expect((await fetch(baseURL + file)).status).toBe(404);
  await openTeam("990101");
  await expect(owner.getByRole("link", { name: "Group 01 - Signed marking.pdf" })).toBeVisible();
  expect(await (await owner.request.get(file)).text()).toBe("%PDF-1.7 signed");
  await noProblems(owner);
  await owner.goto(`${semester}/teams`);
  await expect(owner.getByRole("row").filter({ hasText: "990101" })).toContainText("2/3");
});

test("a teacher sees the finished email first, then Gmail opens with the draft", async () => {
  await owner.goto(`${semester}/emails`);
  await owner.getByLabel("Text", { exact: true }).fill("Dear {{boss}}");
  await owner.getByRole("button", { name: "Save text" }).click();
  await expect(owner.getByText("does not know {{boss}}")).toBeVisible();
  await owner.getByLabel("Subject").fill("Students for {{company}}");
  await owner.getByLabel("Text", { exact: true }).fill("Dear {{contact}},\n{{students}}\n{{teacher}}");
  await owner.getByRole("button", { name: "Save text" }).click();
  await expect(owner.getByRole("button", { name: "Put the first text back" })).toBeVisible();
  await noProblems(owner);

  await owner.getByRole("button", { name: "Send email for Group 02" }).click();
  const popup = owner.getByRole("dialog", { name: "Email for Group 02" });
  await expect(popup).toContainText("owner@example.test");
  await expect(popup).toContainText("hr@example.test");
  await expect(popup).toContainText("Students for Saved Invented Company");
  await expect(popup).toContainText("1. Invented Member 2 - 990102");
  await noProblems(owner);
  await owner.context().route("https://mail.google.com/**", (route) => route.fulfill({ body: "Gmail" }));
  const tab = owner.context().waitForEvent("page");
  await popup.getByRole("link", { name: "Open in Gmail" }).click();
  const gmail = new URL((await tab).url()).searchParams;
  expect([gmail.get("to"), gmail.get("su"), gmail.get("authuser")]).toEqual(["hr@example.test", "Students for Saved Invented Company", "owner@example.test"]);
  expect(gmail.get("body")).toContain("Dear Invented Contact,\r\n1. Invented Member 2");
  await (await tab).close();
  // Opening the draft alone records nothing.
  await owner.reload();
  await expect(owner.getByText("Not emailed", { exact: true })).toHaveCount(1);
  await owner.getByRole("button", { name: "Send email for Group 02" }).click();
  await popup.getByRole("link", { name: "Open in Gmail" }).click();
  await popup.getByRole("button", { name: "Yes, mark as emailed" }).click();
  await expect(popup).toBeHidden();
  await expect(owner.getByRole("button", { name: "Send again for Group 02" })).toBeVisible();
});

test("the lists for the CR can be copied", async () => {
  await owner.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await owner.goto(semester);
  await owner.getByRole("button", { name: "Copy Groups with missing documents" }).click();
  await expect(owner.getByText("Copied")).toBeVisible();
  const copied = await owner.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Group 01 (Invented Member 1): Presentation");
  await owner.getByText("Show the message").first().click();
  await noProblems(owner);
});

test("a company declines, and the leader is asked for a new one", async () => {
  await openTeam("990101");
  await owner.getByRole("button", { name: "The company declined" }).click();
  await expect(owner.getByText("The leader is asked to enter a new company.")).toBeVisible();
  await leader.goto("/team");
  await leader.getByRole("link", { name: "Enter a new company" }).click();
  await expect(leader.getByRole("heading", { level: 1, name: "Ask for a change" })).toBeVisible();
});

test("a teacher can print and download the student list, but only in assigned semesters, and leaders can't at all", async ({ browser }) => {
  const teacher = await newPage(browser);
  await signIn(teacher, people.teacher);
  await expect(teacher).toHaveURL("/admin");
  const status = async (page: Page, address: string) => (await page.request.get(address)).status();
  expect(await status(teacher, `/api/forms/${semesters.assigned.id}/letter`)).toBe(200);
  expect(await status(teacher, `/api/forms/${semesters.other.id}/letter`)).toBe(404);
  expect(await status(leader, `/api/forms/${semesters.assigned.id}/letter`)).toBe(404);
  expect((await fetch(`${baseURL}/api/forms/${semesters.assigned.id}/letter`)).status).toBe(404);
  const list = (id: string) => `/api/students/export/${id}`;
  expect(await status(teacher, list(semesters.other.id))).toBe(404);
  expect(await status(leader, list(semesters.assigned.id))).toBe(404);
  expect((await fetch(`${baseURL}${list(semesters.assigned.id)}`)).status).toBe(404);
  await teacher.goto(`${semester}/students`);
  const download = teacher.waitForEvent("download");
  await teacher.getByRole("link", { name: "Download Excel" }).click();
  expect((await download).suggestedFilename()).toBe("Invented Winter - Students.xlsx");
  await teacher.goto(`${settings}/forms`);
  await expect(teacher.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await teacher.goto("/admin/settings");
  await expect(teacher.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("a copied request of a teacher does nothing for a leader or a stranger", async ({ browser, baseURL }) => {
  await openTeam("990102");
  const sent = owner.waitForRequest((request) => request.method() === "POST" && !!request.headers()["next-action"]);
  await owner.getByLabel("New note").fill("Copied invented note");
  await owner.getByRole("button", { name: "Add note" }).click();
  const request = await sent;
  await expect(owner.getByText("Copied invented note")).toHaveCount(1);
  const headers = Object.entries(await request.allHeaders());
  const plain = Object.fromEntries(headers.filter(([name]) => !name.startsWith(":") && !["cookie", "content-length"].includes(name)));
  const stranger = await browser.newContext({ baseURL });
  for (const context of [leader.context(), stranger]) {
    const answer = await context.request.post(request.url(), { headers: plain, data: request.postDataBuffer()!, maxRedirects: 0 });
    expect(await answer.text()).not.toContain("Saved.");
    for (const path of ["/admin", "/admin/people", "/admin/semesters", "/admin/settings", "/admin/settings/drive", "/admin/backup", new URL(request.url()).pathname]) {
      const page = await (await context.request.get(path)).text();
      for (const secret of ["Copied invented note", "owner@example.test", "990102", "Google Drive is"]) expect(page, path).not.toContain(secret);
    }
  }
  // The same copy works for the teacher, so the test above really tried it.
  await owner.context().request.post(request.url(), { headers: plain, data: request.postDataBuffer()!, maxRedirects: 0 });
  await owner.reload();
  await expect(owner.getByText("Copied invented note")).toHaveCount(2);
});

test("a teacher edits a whole group and deletes it, and the student table shows the groups", async () => {
  await owner.goto(`${semester}/students?sort=group`);
  const row = (id: string) => owner.getByRole("row").filter({ hasText: id });
  const group = (id: string) => owner.getByLabel(`Group of ${id}`);
  // The groups are filled in when somebody touches the field, or reaches it with the keyboard.
  const choose = async (id: string, name: string) => {
    await group(id).click();
    await group(id).selectOption(name);
  };
  await expect(group("990105").getByRole("option")).toHaveCount(1);
  await expect(async () => {
    await group("990105").dispatchEvent("pointerdown");
    await expect(group("990105").getByRole("option")).toHaveText(["No group", "Group 01", "Group 02", "+ New group"], { timeout: 500 });
  }).toPass();
  const shown = (id: string) => group(id).evaluate((field: HTMLSelectElement) => field.selectedOptions[0]!.text);
  await expect(row("990101")).toContainText("Leader");
  await expect(group("990101")).toHaveCount(0);
  expect(await shown("990112")).toBe("Group 02");
  expect(await shown("990105")).toBe("No group");
  await choose("990105", "Group 01");
  await owner.getByRole("button", { name: "Save the group of 990105" }).click();
  await expect(row("990105")).toContainText("Saved Invented Company");
  expect(await shown("990105")).toBe("Group 01");
  await choose("990105", "No group");
  await owner.getByRole("button", { name: "Save the group of 990105" }).click();
  await expect(row("990105")).not.toContainText("Saved Invented Company");
  const colour = (id: string) => row(id).getByRole("cell").nth(4).evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(await colour("990101")).toBe(await colour("990111"));
  expect(await colour("990101")).not.toBe(await colour("990102"));
  await noProblems(owner);

  await openTeam("990102");
  await owner.getByRole("link", { name: "Edit or delete" }).click();
  await expect(owner.getByText("Remove members")).toHaveCount(0);
  await owner.getByLabel("Number", { exact: true }).fill("1");
  await owner.getByRole("button", { name: "Save number" }).click();
  await expect(owner.getByText("Another team already has Group 01.")).toBeVisible();
  await owner.getByLabel("Work that your team will do").fill("Networking");
  await owner.getByRole("button", { name: "Save company" }).click();
  await expect(owner.getByText("The company was changed.")).toBeVisible();
  await noProblems(owner);
  await owner.goto(`${semester}/students`);
  await choose("990105", "+ New group");
  await owner.getByRole("button", { name: "Save the group of 990105" }).click();
  await expect(row("990105")).toContainText("Group 03");
  await expect(row("990105")).toContainText("Leader");
  await owner.goto(`${semester}/teams`);
  await expect(owner.getByText("Not in the letters, because the company is missing: Group 03.")).toBeVisible();
  await owner.getByRole("link", { name: /^990105/ }).click();
  await expect(owner.getByText("This group has no company yet.")).toBeVisible();
  await noProblems(owner);
  await owner.getByRole("link", { name: "Enter the company" }).click();
  await owner.getByLabel("Company name").fill("Invented New Company");
  await owner.getByLabel("Company address").fill("New Road 9");
  await owner.getByLabel("Name of the HR officer").fill("Invented Contact");
  await owner.getByLabel("Job title of this person").fill("HR");
  await owner.getByLabel("Email address of the company").fill("hr@example.test");
  await owner.getByLabel("Phone number of the company").fill("01000000000");
  await owner.getByLabel("Work that your team will do").fill("Web");
  await owner.getByLabel("Start date").fill("2031-01-10");
  await owner.getByLabel("End date").fill("2031-02-10");
  await owner.getByRole("button", { name: "Save company" }).click();
  await expect(owner.getByText("The company was changed.")).toBeVisible();
  await owner.goto(`${semester}/teams`);
  await expect(owner.getByText("Not in the letters")).toHaveCount(0);

  await openTeam("990102");
  await owner.getByRole("link", { name: "Edit or delete" }).click();
  await owner.getByRole("button", { name: "Delete Group 02" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Teams" })).toBeVisible();
  await expect(owner.getByText("Group 02")).toHaveCount(0);
});

test("a teacher merges and edits companies in the own semester, and all their groups change", async ({ browser }) => {
  const teacher = await newPage(browser);
  teacher.on("dialog", (dialog) => dialog.accept());
  await signIn(teacher, people.teacher);
  await expect(teacher).toHaveURL("/admin");
  await teacher.goto(`${semester}/companies`);
  const rows = teacher.getByRole("region", { name: "Companies" }).getByRole("row");
  const boxes = teacher.getByRole("checkbox");
  const before = await boxes.count();
  expect(before).toBeGreaterThan(1);
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await expect(teacher.getByRole("heading", { name: "Merge 2 companies into one" })).toBeVisible();
  await noProblems(teacher);
  await teacher.getByRole("button", { name: "Merge", exact: true }).click();
  // The heading, one company less, and the total.
  await expect(rows).toHaveCount(before + 1);
  await expect(teacher.getByText("Main", { exact: true }).last()).toBeVisible();

  await rows.nth(1).getByRole("link", { name: /^Edit/ }).click();
  await teacher.getByLabel("Company name").fill("Changed Invented Company");
  await teacher.getByLabel("Name of the HR officer").fill("01000000000");
  await teacher.getByRole("button", { name: "Save company" }).click();
  await expect(teacher.getByText("Write a person's name in")).toBeVisible();
  await teacher.getByLabel("Name of the HR officer").fill("Changed Contact");
  await noProblems(teacher);
  await teacher.getByRole("button", { name: "Save company" }).click();
  await expect(rows.nth(1)).toContainText("Changed Invented Company");
  await rows.nth(1).getByRole("link", { name: "Group 01" }).click();
  await expect(teacher.getByText("Changed Contact, ")).toBeVisible();

  for (const path of [`/admin/s/${semesters.other.id}/companies`, "/admin/companies"]) {
    await teacher.goto(path);
    await expect(teacher.getByRole("heading", { name: "Page not found" })).toBeVisible();
  }
});
