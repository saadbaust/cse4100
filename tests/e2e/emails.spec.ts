import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { makeWord, readWord } from "../support/docx";
import { readMail } from "../support/fake-gmail";
import { people, semesters } from "../support/invented";
import { noProblems } from "./no-problems";
import { connectDrive, signIn } from "./sign-in";

test.describe.configure({ mode: "serial" });

let owner: Page;
let leader: Page;
const baseURL = "http://localhost:3108";
const semester = `/admin/s/${semesters.assigned.id}`;
const newPage = async (browser: Browser) => (await browser.newContext({ baseURL, viewport: { width: 360, height: 740 } })).newPage();
const sent = async () => ((await (await fetch("http://127.0.0.1:4108/gmail/sent")).json()) as string[]).map(readMail);
const word = (name: string, text: string[]) => ({
  name, mimeType: "application/octet-stream", buffer: makeWord(text.map((row) => [row])),
});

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

test("without an email account, the text can still be copied and marked as sent", async () => {
  await openTeam("990102");
  await owner.getByRole("link", { name: "Prepare the email" }).click();
  await expect(owner.getByText("No email account is connected")).toBeVisible();
  await expect(owner.getByRole("button", { name: "Send email" })).toHaveCount(0);
  await expect(owner.getByRole("button", { name: "Copy email" })).toBeVisible();
  await noProblems(owner);
});

test("the email account is connected and tested", async () => {
  await connectDrive(owner, 4108, "email-not-ticked");
  await expect(owner.getByText("was not ticked")).toBeVisible();
  await connectDrive(owner, 4108, "email-code");
  await expect(owner.getByText("The email account is connected.")).toBeVisible();
  await expect(owner.getByText("mail@example.test")).toBeVisible();
  await owner.getByRole("button", { name: "Send me a test email" }).click();
  await expect(owner.getByText("The email was sent to owner@example.test")).toBeVisible();
  expect(await sent()).toMatchObject([{ to: "owner@example.test" }]);
  await noProblems(owner);
});

test("a super admin changes an email text, and wrong words are refused", async () => {
  await owner.goto(`${semester}/settings/emails`);
  await owner.getByText("First email to a company").click();
  const subject = owner.getByLabel("Subject").first();
  await subject.fill("Students for {{compny}}");
  await owner.getByRole("button", { name: "Save text" }).first().click();
  await expect(owner.getByText("The app does not know {{compny}}")).toBeVisible();
  await subject.fill("Students for {{company}}");
  await owner.getByRole("button", { name: "Save text" }).first().click();
  await expect(owner.getByText("The app does not know")).toHaveCount(0);
  await owner.reload();
  await owner.getByText("First email to a company").click();
  await expect(subject).toHaveValue("Students for {{company}}");
  await noProblems(owner);
});

test("one email introduces two teams, after a preview that can be changed", async () => {
  await openTeam("990101");
  await owner.getByRole("link", { name: "Write to the company" }).click();
  await owner.getByRole("checkbox", { name: /Group 02/ }).check();
  await owner.getByRole("button", { name: "Update the text" }).click();
  const text = owner.getByLabel("Text", { exact: true });
  await expect(text).toHaveValue(/Group 02, 10 Jan 2031 to 30 Jan 2031/);
  await text.fill(`Hello from me.\n${await text.inputValue()}`);
  await noProblems(owner);
  await owner.getByRole("button", { name: "Send email" }).dblclick();
  await expect(owner.getByText("The company was emailed")).toBeVisible();
  const list = await sent();
  expect(list).toHaveLength(2);
  expect(list[1]).toMatchObject({ to: "hr@example.test", subject: "Students for Saved Invented Company", body: expect.stringMatching(/^Hello from me\./) });

  await owner.goto(`${semester}/teams`);
  await expect(owner.getByRole("cell", { name: "Emailed", exact: true })).toHaveCount(2);
  await leader.goto("/team");
  await expect(leader.getByText("The company was asked.")).toBeVisible();
});

test("a large text field can't be changed before the page works, so no typed text is lost", async ({ browser }) => {
  const context = await browser.newContext({ baseURL, storageState: await owner.context().storageState(), javaScriptEnabled: false });
  const slow = await context.newPage();
  await slow.goto(`${semester}/settings/emails`);
  await expect(slow.locator("textarea").first()).toHaveAttribute("readonly", "");
  await context.close();
  await owner.goto(`${semester}/settings/emails`);
  await expect(owner.locator("textarea").first()).not.toHaveAttribute("readonly");
});

test("forms are uploaded once and filled in for each team", async () => {
  await openTeam("990101");
  await expect(owner.getByText("Not uploaded yet:")).toBeVisible();
  await owner.getByRole("link", { name: "Upload the files" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Printed forms" })).toBeVisible();
  const files = owner.locator('input[type="file"]');
  const save = (n: number) => owner.getByRole("button", { name: "Save file" }).nth(n).click();
  await files.nth(0).setInputFiles(word("letter.docx", ["No words"]));
  await save(0);
  await expect(owner.getByText("The file must contain {{students}}")).toBeVisible();
  await files.nth(0).setInputFiles(word("letter.docx", ["To {{company}}", "I recommend {{students}}."]));
  await save(0);
  await expect(owner.getByRole("link", { name: "letter.docx" })).toBeVisible();
  await files.nth(1).setInputFiles(word("marks.docx", ["Name: {{student}}"]));
  await save(1);
  await expect(owner.getByRole("link", { name: "marks.docx" })).toBeVisible();
  await files.nth(2).setInputFiles(word("rubrics.docx", ["Rubrics for everyone"]));
  await save(2);
  await expect(owner.getByRole("link", { name: "rubrics.docx" })).toBeVisible();
  await owner.getByLabel("Empty space at the top, in cm").fill("4.5");
  await owner.getByRole("button", { name: "Save space" }).click();
  await expect(owner.getByText("Saved.").last()).toBeVisible();
  await noProblems(owner);

  await openTeam("990101");
  const download = async (name: string) => {
    const [file] = await Promise.all([owner.waitForEvent("download"), owner.getByRole("link", { name }).click()]);
    return { name: file.suggestedFilename(), text: readWord(readFileSync(await file.path())).filter(Boolean) };
  };
  expect(await download("Application letter")).toEqual({
    name: "Group 01 - Application letter.docx",
    text: ["To Saved Invented Company", "I recommend Invented Member 1 (ID 990101), Invented Member 11 (ID 990111)."],
  });
  expect(await download("Mark sheets, one for each student")).toEqual({
    name: "Group 01 - Mark sheet.docx",
    text: ["Name: Invented Member 1", "Name: Invented Member 11"],
  });
  expect(await download("Rubrics page")).toEqual({ name: "rubrics.docx", text: ["Rubrics for everyone"] });
});

test("the steps follow, and the leader is told when the documents are ready", async () => {
  await owner.getByRole("button", { name: "The company confirmed" }).click();
  await owner.getByRole("button", { name: "Documents are ready" }).click();
  await expect(owner.getByRole("button", { name: "The team collected them" })).toBeVisible();
  await expect.poll(async () => (await sent()).at(-1)).toMatchObject({ to: "leader1@example.test", subject: "Your documents are ready" });
  await leader.goto("/team");
  await expect(leader.getByText("Collect your documents.")).toBeVisible();
  await noProblems(leader);
  await owner.reload();
  await expect(owner.getByText("already emailed about this team")).toBeVisible();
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

test("a teacher can print, but only in assigned semesters, and leaders can't at all", async ({ browser }) => {
  const teacher = await newPage(browser);
  await signIn(teacher, people.teacher);
  await expect(teacher).toHaveURL("/admin");
  const status = async (page: Page, address: string) => (await page.request.get(address)).status();
  expect(await status(teacher, `/api/forms/${semesters.assigned.id}/letter`)).toBe(200);
  expect(await status(teacher, `/api/forms/${semesters.other.id}/letter`)).toBe(404);
  expect(await status(leader, `/api/forms/${semesters.assigned.id}/letter`)).toBe(404);
  expect((await fetch(`${baseURL}/api/forms/${semesters.assigned.id}/letter`)).status).toBe(404);
  await teacher.goto(`${semester}/settings/forms`);
  await expect(teacher.getByRole("button", { name: "Save file" })).toHaveCount(0);
  await teacher.goto(`${semester}/settings/emails`);
  await expect(teacher.getByRole("button", { name: "Save text" })).toHaveCount(0);
  await teacher.goto("/admin/settings/email");
  await expect(teacher.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
