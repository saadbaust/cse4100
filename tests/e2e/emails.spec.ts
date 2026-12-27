import { expect, test, type Page } from "@playwright/test";
import { people } from "../support/invented";
import { noProblems } from "./no-problems";
import { signIn } from "./sign-in";

test.describe.configure({ mode: "serial" });

const page = "/admin/s/invented-winter/emails";
let teacher: Page;
test.beforeAll(async ({ browser }) => {
  teacher = await (await browser.newContext({ baseURL: "http://localhost:3111", viewport: { width: 360, height: 740 } })).newPage();
  await teacher.context().route("https://mail.google.com/**", (route) => route.fulfill({ body: "Gmail" }));
  await signIn(teacher, people.teacher);
  await expect(teacher).toHaveURL("/admin");
  await teacher.goto(page);
});

const box = (group: string) => teacher.getByRole("checkbox", { name: `Choose ${group}` });

test("only groups of one company can be ticked together", async () => {
  await expect(teacher.getByRole("heading", { name: "One email for several groups" })).toBeVisible();
  await box("Group 05").check();
  await expect(teacher.getByText("Tick at least one more group of this company.")).toBeVisible();
  await expect(box("Group 02")).toBeDisabled();
  await box("Group 05").uncheck();
  await box("Group 02").check();
  await expect(box("Group 05")).toBeDisabled();
  await expect(box("Group 01")).toBeEnabled();
  await teacher.getByRole("button", { name: "Tick the other 2 groups not emailed yet" }).click();
  await expect(box("Group 04")).toBeChecked();
  await expect(box("Group 01")).not.toBeChecked();
  await box("Group 01").check();
  await expect(teacher.getByText("Already emailed: Group 01.")).toBeVisible();
  await noProblems(teacher);
  await teacher.getByRole("button", { name: "Untick all" }).click();
  await expect(box("Group 05")).toBeEnabled();
});

test("one draft names all groups with their own dates, and one press marks them all", async () => {
  // The group that was emailed before is not ticked.
  await teacher.getByRole("button", { name: "Saved Invented Company (3 groups)" }).click();
  for (const [group, ticked] of [["Group 01", false], ["Group 02", true], ["Group 03", true], ["Group 04", true]] as const) await expect(box(group)).toBeChecked({ checked: ticked });
  await teacher.getByLabel("The groups have different contacts. Send to").selectOption({ label: "Second Contact, HR, second@example.test" });
  await teacher.getByRole("button", { name: "Send one email for 3 groups" }).click();
  const popup = teacher.getByRole("dialog", { name: "Email for Group 02, Group 03 and Group 04" });
  await expect(popup).toContainText("second@example.test");
  await noProblems(teacher);
  const opened = teacher.context().waitForEvent("page");
  await popup.getByRole("link", { name: "Open in Gmail" }).click();
  const gmail = new URL((await opened).url()).searchParams;
  expect(gmail.get("to")).toBe("second@example.test");
  expect(gmail.get("su")).toContain("Group 02, Group 03 and Group 04");
  const body = gmail.get("body")!.replaceAll("\r\n", "\n");
  expect(body).toContain("Group 03 (10 Jan 2031 to 30 Jan 2031)\n1. Invented Member 3 - 990103\n2. Invented Member 13 - 990113\n\nGroup 04 (15 Jan 2031 to 30 Jan 2031)\n1. Invented Member 4 - 990104");
  expect(body).toContain("Planned dates: as given for each group");
  expect(body).not.toContain("Group 01");
  expect(body).not.toContain("Group 05");
  await (await opened).close();

  await popup.getByRole("button", { name: "Yes, mark as emailed" }).dblclick();
  await expect(teacher.getByText("Group 02, Group 03 and Group 04 are marked as emailed.")).toBeVisible();
  await expect(teacher.getByRole("heading", { name: "One email for several groups" })).toHaveCount(0);
  await expect(teacher.getByText("Not emailed", { exact: true })).toHaveCount(1);
  // One group alone works as before.
  await expect(teacher.getByRole("button", { name: "Send email for Group 05" })).toBeVisible();
  await expect(teacher.getByRole("button", { name: "Send again for Group 03" })).toBeVisible();
  await noProblems(teacher);
});
