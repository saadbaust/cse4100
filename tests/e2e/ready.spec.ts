import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { people, semesters } from "../support/invented";
import { signIn } from "./sign-in";

const semester = `/admin/s/${semesters.assigned.id}`;
const publicPages = ["/", "/sign-in-problem", "/no-such-page"];
const leaderPages = ["/register", "/team", "/team/requests"];
const settings = `/admin/semesters/${semesters.assigned.id}`;
const manage = ["/admin/semesters", settings, `${settings}/forms`, "/admin/people", "/admin/settings", "/admin/settings/drive", "/admin/backup"];
const semesterPages = ["", "/teams", "/students", "/students/upload", "/companies"];
const adminPages = ["/admin", "/admin/contact", ...manage, ...semesterPages.map((page) => `${semester}${page}`)];

for (const path of [...publicPages, ...leaderPages, ...adminPages]) {
  test(`${path} is accessible, fits a phone and breaks no security rule`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("404")) problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));

    await page.setViewportSize({ width: 360, height: 740 });
    if (!publicPages.includes(path)) {
      await signIn(page, people.owner);
      await expect(page).toHaveURL("/admin");
    }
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
  await expect(page.getByText(semesters.assigned.name)).toBeVisible();
  const html = await page.content();
  for (const code of [semesters.assigned.code, semesters.other.code]) expect(html).not.toContain(code);
});

test("signed-in people never stop at the home page", async ({ page }) => {
  await signIn(page, people.owner);
  await expect(page).toHaveURL("/admin");
  await page.goto("/");
  await expect(page).toHaveURL("/admin");
  await page.getByRole("link", { name: `Open ${semesters.assigned.name}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("the admin menu works by keyboard and marks the current page", async ({ page }) => {
  await signIn(page, people.owner);
  await expect(page).toHaveURL("/admin");
  await page.goto(`${semester}/teams`);
  const students = page.getByRole("navigation", { name: "Semester" }).getByRole("link", { name: "Students" });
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
  expect(policy).toContain("connect-src 'self' https://www.googleapis.com;");
  expect(second.headers()["content-security-policy"]).not.toBe(policy);
  expect(first.headers()["x-content-type-options"]).toBe("nosniff");
  expect(first.headers()["x-powered-by"]).toBeUndefined();
});

test("the database help page is closed once a database is connected", async ({ page }) => {
  await page.goto("/not-connected");
  await expect(page).toHaveURL("/");
});

test("without signing in, private pages lead to the home page", async ({ page }) => {
  for (const path of [...leaderPages, ...adminPages]) {
    await page.goto(path);
    await expect(page, path).toHaveURL("/");
  }
});

test("a student can't open admin pages, and signing out ends access", async ({ page }) => {
  await signIn(page, people.student);
  await expect(page).toHaveURL("/register");
  for (const path of adminPages) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Page not found" }), path).toBeVisible();
  }
  await page.goto("/register");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await page.goto("/register");
  await expect(page).toHaveURL("/");
});

test("a teacher signs in but can't open the admin settings", async ({ page }) => {
  await signIn(page, people.teacher);
  await expect(page.getByRole("heading", { level: 1, name: "Welcome, Invented Teacher" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin settings" })).toHaveCount(0);
  for (const path of manage) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Page not found" }), path).toBeVisible();
  }
});

test("a teacher sees only the assigned semester, also when changing the address", async ({ page }) => {
  await signIn(page, people.teacher);
  await expect(page.getByRole("link", { name: `Open ${semesters.assigned.name}` })).toBeVisible();
  await expect(page.getByText(semesters.other.name)).toHaveCount(0);
  for (const name of semesterPages.flatMap((name) => [`${semesters.other.id}${name}`, `invented-summer${name}`])) {
    await page.goto(`/admin/s/${name}`);
    await expect(page.getByRole("heading", { name: "Page not found" }), name).toBeVisible();
    await expect(page.getByText(semesters.other.name), name).toHaveCount(0);
  }
});

test("an account without a confirmed email is refused", async ({ page }) => {
  await signIn(page, people.unverified);
  await expect(page.getByText("Google has not confirmed the email address")).toBeVisible();
});

test("setup and recovery are closed after setup", async ({ page }) => {
  await signIn(page, people.owner);
  await expect(page).toHaveURL("/admin");
  for (const path of ["/setup", "/recover"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Page not found" }), path).toBeVisible();
  }
});

test("Google is the only way in, and an invented cookie is useless", async ({ page, request, context, baseURL }) => {
  expect(Object.keys(await (await request.get("/api/auth/providers")).json())).toEqual(["google"]);
  const fake = Buffer.from(JSON.stringify({ userId: crypto.randomUUID() })).toString("base64url");
  await context.addCookies([{ name: "next-auth.session-token", value: `${fake}.${fake}.${fake}`, url: baseURL! }]);
  await page.goto("/admin");
  await expect(page).toHaveURL("/");
});

test("the login cookie can't be read by scripts, and sign-in returns only to this site", async ({ page, context }) => {
  await signIn(page, people.student);
  await expect(page).toHaveURL("/register");
  const cookie = (await context.cookies()).find(({ name }) => name.includes("session-token"));
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  await page.goto("/api/auth/signin?callbackUrl=https://evil.example");
  expect(new URL(page.url()).host).not.toContain("evil");
});

test("a click right after signing in is not lost on a slow computer", async ({ page, context }) => {
  await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await signIn(page, people.owner);
  await page.getByRole("link", { name: "Admin settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Manage semesters" })).toBeVisible({ timeout: 10_000 });
});

test("a super admin sees the app like an admin or a teacher, and the server refuses the rest", async ({ page }) => {
  await signIn(page, people.owner);
  const view = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(view("Super admin")).toHaveAttribute("aria-pressed", "true");
  await view("Teacher").click();
  await expect(view("Teacher")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: "Admin settings" })).toHaveCount(0);
  await expect(page.getByText(semesters.assigned.name)).toHaveCount(0);
  await page.goto("/admin/people");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await view("Admin").click();
  await expect(view("Admin")).toHaveAttribute("aria-pressed", "true");
  await page.goto("/admin/people");
  await expect(page.getByLabel("Role").getByRole("option")).toHaveText(["Admin"]);
  await view("Super admin").click();
  await expect(page.getByRole("link", { name: `Open ${semesters.other.name}` })).toBeVisible();
  await page.goto("/admin/people");
  await expect(page.getByLabel("Role").getByRole("option")).toHaveText(["Admin", "Super admin"]);
});

test("the view can never give rights to someone else", async ({ page, context, baseURL }) => {
  await signIn(page, people.teacher);
  await expect(page).toHaveURL("/admin");
  await expect(page.getByRole("button", { name: "Super admin" })).toHaveCount(0);
  await context.addCookies([{ name: "view-as", value: "admin", url: baseURL! }]);
  await page.goto("/admin/people");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
