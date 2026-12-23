import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const semester = "/admin/s/sample";
const pages = [
  "/", "/setup", "/register", "/team", "/team/uploads", "/team/requests",
  "/admin", "/admin/settings", "/admin/activity",
  `${semester}/teams`, `${semester}/students`, `${semester}/companies`,
  `${semester}/presentations`, `${semester}/notices`, `${semester}/settings`,
  "/no-such-page",
];

for (const path of pages) {
  test(`${path} is accessible, fits a phone and breaks no security rule`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("404")) problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));

    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    const credit = page.getByRole("contentinfo").getByRole("link", { name: "Saad Ahmed" });
    await expect(credit).toHaveAttribute("href", "https://saadbaust.github.io");
    await expect(credit).toHaveAttribute("target", "_blank");
    await expect(credit).toHaveAttribute("rel", "noopener");

    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test("the home page shows the title and never a course code", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Industrial Training" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/cse[\s-]*\d/i);
});

test("setup reports a working database", async ({ page }) => {
  await page.goto("/setup");
  await expect(page.getByText("The database is connected and its tables are ready.")).toBeVisible();
});

test("the admin menu works by keyboard and marks the current page", async ({ page }) => {
  await page.goto(`${semester}/teams`);
  const students = page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Students" });
  await students.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Students" })).toBeVisible();
  await expect(students).toHaveAttribute("aria-current", "page");
});

test("security headers are set and the nonce changes on every request", async ({ request }) => {
  const [first, second] = [await request.get("/"), await request.get("/")];
  const policy = first.headers()["content-security-policy"] ?? "";
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain("unsafe");
  expect(second.headers()["content-security-policy"]).not.toBe(policy);
  expect(first.headers()["x-content-type-options"]).toBe("nosniff");
  expect(first.headers()["x-powered-by"]).toBeUndefined();
});

test("the database help page is closed once a database is connected", async ({ page }) => {
  await page.goto("/not-connected");
  await expect(page).toHaveURL("/");
});
