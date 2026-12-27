import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { people, semesters } from "../support/invented";
import { noProblems } from "./no-problems";
import { passUploads, signIn } from "./sign-in";

test.describe.configure({ mode: "serial" });

let leader: Page;
let owner: Page;
let photo: { name: string; mimeType: string; buffer: Buffer };
const baseURL = "http://localhost:3107";
const newPage = async (browser: Browser) => (await browser.newContext({ baseURL, viewport: { width: 360, height: 740 } })).newPage();
const teams = `/admin/s/${semesters.assigned.id}/teams`;

test.beforeAll(async ({ browser }) => {
  [leader, owner] = [await newPage(browser), await newPage(browser)];
  photo = {
    name: "card.jpg",
    mimeType: "image/jpeg",
    buffer: await sharp({ create: { width: 60, height: 40, channels: 3, background: "#0a7a3b" } }).jpeg().toBuffer(),
  };
  await passUploads(leader, 4107);
  owner.on("dialog", (dialog) => dialog.accept());
  await signIn(owner, people.owner);
  await expect(owner).toHaveURL("/admin");
});

async function enterCode(page: Page, code: string) {
  await page.getByLabel("Course code").fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
}

async function choose(page: Page, field: string, text: string) {
  await page.getByRole("combobox", { name: field }).fill(text);
  await page.getByRole("option", { name: text }).click();
}

async function fillIn(page: Page, own: string) {
  await choose(page, "Your own student ID", own);
  await page.getByLabel("Your phone number").fill("+880 1000 000000");
  await page.getByLabel("Photo of your own student ID card").setInputFiles(photo);
  await page.getByLabel("Name of the HR officer").fill("Invented Contact");
  await page.getByLabel("Job title of this person").fill("HR Manager");
  await page.getByLabel("Email address of the company").fill("hr@example.test");
  await page.getByLabel("Phone number of the company").fill("01000000000");
  await page.getByLabel("Work that your team will do").fill("Web development");
  await page.getByLabel("Start date").fill("2031-01-10");
  await page.getByLabel("End date").fill("2031-02-10");
}
const send = (page: Page) => page.getByRole("button", { name: "Send registration" }).click();

test("a stranger sees no student, and the sixth wrong code is blocked", async ({ browser }) => {
  const stranger = await newPage(browser);
  expect((await stranger.request.get("/api/students/search?q=9901")).status()).toBe(401);
  await signIn(stranger, people.stranger);
  await expect(stranger.getByLabel("Course code")).toBeVisible();
  const answer = await stranger.request.get("/api/students/search?q=9901");
  expect(answer.status()).toBe(403);
  expect(await answer.text()).not.toContain("Invented");
  for (let i = 0; i < 5; i++) {
    await enterCode(stranger, `wrong ${i}`);
    await expect(stranger.getByText("This code is not correct.")).toBeVisible();
    await expect(stranger.getByRole("button", { name: "Continue" })).toBeEnabled();
  }
  await enterCode(stranger, semesters.assigned.code);
  await expect(stranger.getByText("Please wait 30 minutes")).toBeVisible();
});

test("the leader enters the code in another spelling and gets an accessible form", async () => {
  await signIn(leader, people.student);
  await enterCode(leader, "sample-1234");
  await expect(leader.getByText("1. Your team")).toBeVisible();
  await leader.getByRole("combobox", { name: "Other members" }).fill("9901");
  const found = leader.getByRole("listbox", { name: "Other members" }).getByRole("option");
  await expect(found).toHaveCount(10);
  await noProblems(leader);
  await leader.keyboard.press("Escape");
  await expect(found).toHaveCount(0);
  await leader.getByRole("combobox", { name: "Other members" }).fill("");
});

test("members are chosen by keyboard, and typed text that was not chosen is not lost silently", async () => {
  const members = leader.getByRole("combobox", { name: "Other members" });
  await members.fill("99");
  await expect(leader.getByText("Type at least 3 characters.")).toBeVisible();
  await members.fill("member 1");
  await expect(leader.getByRole("listbox", { name: "Other members" }).getByRole("option").first()).toBeVisible();
  await members.press("ArrowDown");
  await members.press("Enter");
  await expect(leader.getByRole("list", { name: "Chosen members" }).getByText("990101 Invented Member 1")).toBeVisible();
  await members.fill("990101");
  await expect(leader.getByRole("option", { name: "Already chosen" })).toHaveAttribute("aria-disabled", "true");
  await members.fill("nobody at all");
  await expect(leader.getByText("No student found.")).toBeVisible();
  expect(await members.evaluate((input: HTMLInputElement) => input.validationMessage)).toContain("Choose a student from the list");
  await members.fill("");
  await choose(leader, "Other members", "990102");
  await leader.getByRole("button", { name: "Remove 990102" }).click();
  await expect(leader.getByRole("list", { name: "Chosen members" }).getByRole("listitem")).toHaveCount(1);
});

test("mistakes are explained and nothing that was typed is lost", async () => {
  await fillIn(leader, "990103");
  await leader.getByLabel("Company name").fill("Invented Company");
  await leader.getByLabel("Company address").fill("Invented Road 1");
  await leader.getByLabel("Name of the HR officer").fill("+880 1000 000000");
  await send(leader);
  await expect(leader.getByText("Write a person's name in")).toBeVisible();
  await leader.getByLabel("Name of the HR officer").fill("Invented Contact");
  await leader.getByLabel("End date").fill("2031-01-20");
  await send(leader);
  await expect(leader.getByText("The dates must cover at least 14 days.")).toBeVisible();
  await expect(leader.getByLabel("Company name")).toHaveValue("Invented Company");
  await leader.getByLabel("End date").fill("2031-01-23");

  const card = leader.getByLabel("Photo of your own student ID card");
  await card.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("text") });
  await expect(leader.getByText("Please choose a JPG or PNG file.")).toBeVisible();
  await card.setInputFiles({ ...photo, buffer: Buffer.alloc(10_000_001) });
  await expect(leader.getByText("The file must be smaller than 10 MB.")).toBeVisible();
  await card.setInputFiles({ ...photo, buffer: Buffer.from("MZ a program") });
  await expect(leader.getByText("The file must be")).toHaveCount(0);
  await expect(leader.getByText(photo.name)).toBeVisible();
  await noProblems(leader);
  await send(leader);
  await expect(leader.getByText("This is not a real JPG file.")).toBeVisible();
  await leader.getByLabel("Photo of your own student ID card").setInputFiles(photo);
});

test("registration closes while the leader fills in the form, then opens again", async () => {
  const set = async (value: string) => {
    await owner.goto(`/admin/semesters/${semesters.assigned.id}`);
    await owner.getByLabel("Registration", { exact: true }).selectOption(value);
    await owner.getByRole("button", { name: "Save settings" }).click();
    await expect(owner.getByText("Saved.", { exact: true })).toBeVisible();
  };
  await set("closed");
  await send(leader);
  await expect(leader.getByText("Registration has just closed")).toBeVisible();
  await expect(leader.getByLabel("Company name")).toHaveValue("Invented Company");
  await set("open");
});

test("the team is sent, and only the teachers can open the ID card", async () => {
  await send(leader);
  await expect(leader.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
  await expect(leader.getByText("990103 Invented Member 3")).toBeVisible();
  await expect(leader.getByText("990101 Invented Member 1")).toBeVisible();
  await expect(leader.getByText("10 Jan 2031 to 23 Jan 2031")).toBeVisible();
  await leader.goto("/register");
  await expect(leader.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
  await noProblems(leader);

  await owner.goto(teams);
  await noProblems(owner);
  await owner.getByRole("link", { name: "990103 Invented Member 3" }).click();
  const image = owner.getByRole("img", { name: /ID card sent by the leader/ });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(60);
  await noProblems(owner);
  const card = (await image.getAttribute("src"))!;
  expect((await (await owner.request.get(card)).body()).equals(photo.buffer)).toBe(true);
  expect((await leader.request.get(card)).status()).toBe(404);
});

test("no earlier companies are shown, and too many teams pause registration", async ({ browser }) => {
  for (const [name, own] of [["second", "990104"], ["third", "990105"]] as const) {
    const page = await newPage(browser);
    await passUploads(page, 4107);
    await signIn(page, { ...people.student, sub: `google-${name}`, email: `${name}@example.test` });
    await enterCode(page, semesters.assigned.code);
    await fillIn(page, own);
    await expect(page.getByText("Saved Invented Company")).toHaveCount(0);
    await page.getByLabel("Company name").fill("Invented Company");
    await page.getByLabel("Company address").fill("Invented Road 1");
    await send(page);
    if (name === "second") await expect(page.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
    else await expect(page.getByText("registration is paused")).toBeVisible();
    if (name === "second") continue;

    await owner.goto(teams);
    await expect(owner.getByText("Registration was paused on")).toBeVisible();
    await owner.goto(`/admin/semesters/${semesters.assigned.id}`);
    await owner.getByRole("button", { name: "Resume registration" }).click();
    await expect(owner.getByRole("heading", { name: "Registration is paused" })).toHaveCount(0);
    await send(page);
    await expect(page.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
  }
});

const openTeam = async (own: string) => {
  await owner.goto(teams);
  await owner.getByRole("link", { name: new RegExp(`^${own}`) }).click();
  await expect(owner.getByRole("heading", { name: "ID card of the leader" })).toBeVisible();
};

test("a rejected leader reads the reason, corrects the filled form and sends it again", async () => {
  await openTeam("990103");
  await owner.getByLabel("Reason").fill("The company address is wrong.");
  await owner.getByRole("button", { name: "Reject this team" }).click();
  await expect(owner.getByText("Rejected on")).toBeVisible();
  await expect(owner.getByText("There is no photo.")).toBeVisible();

  // A teacher marks a company as full, and another one as the main company.
  const companies = teams.replace(/teams$/, "companies");
  await owner.goto(companies);
  await owner.getByLabel("A full company that is not in the list").fill("Never Used Ltd.");
  await owner.getByRole("button", { name: "Add as full" }).click();
  await expect(owner.getByRole("button", { name: "Open again: Never Used Ltd." })).toBeVisible();
  await owner.getByRole("button", { name: "Full: Invented Company" }).first().click();
  await owner.getByRole("button", { name: "Make main: Invented Company" }).first().click();
  await expect(owner.getByRole("button", { name: "Not main: Invented Company" })).toBeVisible();
  await expect(owner.getByRole("cell", { name: "Main Full", exact: true })).toBeVisible();
  await noProblems(owner);
  await leader.goto("/register");
  await expect(leader.getByText("These companies are full. You can't apply there:")).toBeVisible();
  const refusal = leader.getByText("is full and takes no more students");
  await expect(refusal).toHaveCount(1);
  await expect(leader.getByRole("option", { name: "Invented Company (full)" })).toBeDisabled();
  await leader.getByLabel("Company", { exact: true }).selectOption("Another company (write its details)");
  await leader.getByLabel("Company name").fill("INVENTED company Ltd");
  await expect(refusal).toHaveCount(1);
  await leader.getByLabel("Company name").fill("Free Company");
  await expect(refusal).toHaveCount(0);
  await noProblems(leader);

  // Opened again, the main company can be chosen without typing.
  await owner.getByRole("button", { name: "Open again: Invented Company" }).first().click();
  await expect(owner.getByRole("button", { name: "Full: Invented Company" }).first()).toBeVisible();
  await leader.goto("/register");
  await expect(leader.getByText("This company is full.")).toBeVisible();
  // Everything can be corrected, although a teacher made this company a main one.
  await expect(leader.getByLabel("Company name")).toHaveValue("Invented Company");
  await expect(leader.getByLabel("Email address of the company")).toHaveValue("hr@example.test");
  await expect(leader.getByText("What you write here is kept as you write it.")).toBeVisible();
  await noProblems(leader);
  await leader.getByLabel("Company", { exact: true }).selectOption("Invented Company");
  await expect(leader.getByLabel("Company name")).toHaveCount(0);
  await expect(leader.getByText("Invented Road 1")).toBeVisible();
  await noProblems(leader);
  await owner.getByRole("button", { name: "Not main: Invented Company" }).click();
  await expect(owner.getByRole("button", { name: "Not main: Invented Company" })).toHaveCount(0);
  await owner.getByRole("button", { name: "Delete: Never Used Ltd." }).click();
  await expect(owner.getByText("Never Used Ltd.")).toHaveCount(0);

  await leader.goto("/register");
  await expect(leader.getByText("The company address is wrong.")).toBeVisible();
  await expect(leader.getByText("990103 Invented Member 3")).toBeVisible();
  await expect(leader.getByLabel("Company name")).toHaveValue("Invented Company");
  await expect(leader.getByLabel("Start date")).toHaveValue("2031-01-10");
  await leader.getByLabel("Company address").fill("Correct Road 7");
  await leader.getByLabel("Photo of your own student ID card").setInputFiles(photo);
  await noProblems(leader);
  await send(leader);
  await expect(leader.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
});

test("a team is approved only with the needed ticks, and the leader sees the group", async () => {
  await openTeam("990103");
  await expect(owner.getByText("Correct Road 7")).toBeVisible();
  await expect(owner.getByText("No team has used this company before.")).toBeVisible();
  await owner.getByRole("button", { name: "Approve this team" }).click();
  await expect(owner.getByText("Tick that you checked the leader.")).toBeVisible();
  await owner.getByLabel("The ID card matches").check();
  await owner.getByLabel("The class group has no objection").check();
  await owner.getByLabel("The company is verified").check();
  await owner.getByRole("button", { name: "Approve this team" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Group 01" })).toBeVisible();
  await expect(owner.getByText("is not ready yet")).toHaveCount(0);
  await expect(owner.getByText("Verified on")).toBeVisible();
  await noProblems(owner);

  await leader.goto("/continue");
  await expect(leader.getByRole("heading", { level: 1, name: "Group 01" })).toBeVisible();
  await noProblems(leader);
  const admin = await leader.goto(new URL(owner.url()).pathname);
  expect(await admin!.text()).not.toContain("Correct Road 7");
  await expect(leader.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("the leader asks for another member, and a teacher agrees", async () => {
  await leader.goto("/team/requests");
  await leader.getByText("Add or remove members").click();
  await leader.getByRole("button", { name: "Send request" }).first().click();
  await expect(leader.getByText("Choose who to add or remove.")).toBeVisible();
  await choose(leader, "Add members", "990110");
  await leader.getByRole("button", { name: "Send request" }).first().click();
  await expect(leader.getByText("Waiting for an answer")).toBeVisible();
  await leader.getByText("Go to another company").click();
  await noProblems(leader);

  await owner.goto(`${teams}?show=requests`);
  await owner.getByRole("link", { name: /^990103/ }).click();
  await expect(owner.getByText("990110 Invented Member 10")).toBeVisible();
  await noProblems(owner);
  await owner.getByRole("button", { name: "Approve the change" }).click();
  await expect(owner.getByRole("heading", { name: "The leader asks for a change" })).toHaveCount(0);
  await leader.goto("/team");
  await expect(leader.getByText("990110 Invented Member 10")).toBeVisible();
});

test("several teams are rejected at once, and an approval can be undone", async () => {
  await owner.goto(teams);
  await owner.getByLabel("Choose the team of 990104").check();
  await owner.getByLabel("Choose the team of 990105").check();
  await owner.getByLabel("Reason").fill("Only a test.");
  await owner.getByRole("button", { name: "Reject the ticked teams" }).click();
  await expect(owner.getByRole("cell", { name: "Rejected", exact: true })).toHaveCount(2);

  await openTeam("990103");
  await owner.getByLabel("New note").fill("Called the company.");
  await owner.getByRole("button", { name: "Add note" }).click();
  await expect(owner.getByText("Called the company.")).toBeVisible();
  await owner.getByRole("button", { name: "Undo the approval" }).click();
  await expect(owner.getByRole("heading", { name: "Approve", exact: true })).toBeVisible();
  await leader.goto("/team");
  await expect(leader.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
});

test("a teacher approves a rejected team, and the leader has nothing to send again", async () => {
  await openTeam("990103");
  await owner.getByLabel("Reason").fill("Rejected by mistake.");
  await owner.getByRole("button", { name: "Reject this team" }).click();
  await expect(owner.getByRole("heading", { name: "Approve anyway" })).toBeVisible();
  await noProblems(owner);
  await owner.getByRole("button", { name: "Change to pending" }).click();
  await expect(owner.getByLabel("I checked the students myself, without an ID card photo")).toBeVisible();
  await leader.goto("/continue");
  await expect(leader.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
  await owner.getByLabel("Reason").fill("Rejected by mistake.");
  await owner.getByRole("button", { name: "Reject this team" }).click();
  await owner.getByRole("button", { name: "Approve this rejected team" }).click();
  await expect(owner.getByText("Tick that you checked the students yourself.")).toBeVisible();
  await owner.getByLabel("I checked the students myself").check();
  await owner.getByLabel("The class group has no objection").check();
  await owner.getByRole("button", { name: "Approve this rejected team" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Group 01" })).toBeVisible();
  await expect(owner.getByText("Rejected by mistake.")).toHaveCount(0);
  await leader.goto("/continue");
  await expect(leader.getByRole("heading", { level: 1, name: "Group 01" })).toBeVisible();
});
