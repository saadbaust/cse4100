import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { people, semesters } from "../support/invented";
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
  await page.getByLabel("HR or contact person").fill("Invented Contact");
  await page.getByLabel("Designation").fill("HR Manager");
  await page.getByLabel("Official email").fill("hr@example.test");
  await page.getByLabel("Company phone").fill("01000000000");
  await page.getByLabel("Type of work").fill("Web development");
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
  expect(await leader.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const { violations } = await new AxeBuilder({ page: leader }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);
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
  await leader.getByLabel("End date").fill("2031-01-20");
  await send(leader);
  await expect(leader.getByText("The dates must cover at least 14 days.")).toBeVisible();
  await expect(leader.getByLabel("Company name")).toHaveValue("Invented Company");
  await leader.getByLabel("End date").fill("2031-01-23");

  await leader.getByLabel("Photo of your own student ID card").setInputFiles({ ...photo, buffer: Buffer.from("MZ a program") });
  await send(leader);
  await expect(leader.getByText("This is not a real JPG file.")).toBeVisible();
  await leader.getByLabel("Photo of your own student ID card").setInputFiles(photo);
});

test("registration closes while the leader fills in the form, then opens again", async () => {
  const set = async (value: string) => {
    await owner.goto(`/admin/s/${semesters.assigned.id}/settings`);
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
  const { violations } = await new AxeBuilder({ page: leader }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);

  await owner.goto(teams);
  await expect(owner.getByRole("cell", { name: "990103 Invented Member 3" })).toBeVisible();
  expect(await owner.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const card = (await owner.getByRole("link", { name: "Open the ID card of 990103" }).getAttribute("href"))!;
  expect((await (await owner.request.get(card)).body()).equals(photo.buffer)).toBe(true);
  expect((await leader.request.get(card)).status()).toBe(404);
});

test("a saved company can be picked, and too many teams pause registration", async ({ browser }) => {
  for (const [name, own] of [["second", "990104"], ["third", "990105"]] as const) {
    const page = await newPage(browser);
    await passUploads(page, 4107);
    await signIn(page, { ...people.student, sub: `google-${name}`, email: `${name}@example.test` });
    await enterCode(page, semesters.assigned.code);
    await fillIn(page, own);
    await page.getByLabel("Company", { exact: true }).selectOption("Saved Invented Company");
    await expect(page.getByText("Saved Road 5")).toBeVisible();
    await expect(page.getByLabel("Company name")).toHaveCount(0);
    await send(page);
    if (name === "second") await expect(page.getByText("Waiting for approval")).toBeVisible();
    else await expect(page.getByText("registration is paused")).toBeVisible();
    if (name === "second") continue;

    await owner.goto(teams);
    await expect(owner.getByText("Registration was paused on")).toBeVisible();
    await owner.goto(`/admin/s/${semesters.assigned.id}/settings`);
    await owner.getByRole("button", { name: "Resume registration" }).click();
    await expect(owner.getByText("Registration was paused on")).toHaveCount(0);
    await send(page);
    await expect(page.getByRole("heading", { level: 1, name: "Waiting for approval" })).toBeVisible();
  }
});
