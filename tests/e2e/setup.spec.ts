import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { client, people } from "../support/invented";
import { signIn } from "./sign-in";

test("the whole wizard, with strangers trying to get in", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 740 });
  const stranger = await (await browser.newContext({ baseURL })).newPage();

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open setup" }).click();

  await test.step("the guide shows the right addresses and fits a phone", async () => {
    await expect(page.getByText(`${baseURL}/api/auth/callback/google`)).toBeVisible();
    await expect(page.getByText(`${baseURL}/api/google/callback`)).toBeVisible();
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy the login address" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/api/auth/callback/google`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  await test.step("wrong values are explained and not saved", async () => {
    await page.getByLabel("Client ID").fill("something");
    await page.getByLabel("Client Secret").fill("wrong-wrong-wrong-wrong");
    await page.getByRole("button", { name: "Test and save" }).click();
    await expect(page.getByText("The Client ID should look like")).toBeVisible();
    await page.getByLabel("Client ID").fill(client.clientId);
    await page.getByLabel("Client Secret").fill("wrong-wrong-wrong-wrong");
    await page.getByRole("button", { name: "Test and save" }).click();
    await expect(page.getByText("Google does not accept this Client ID")).toBeVisible();
  });

  await page.getByLabel("Client ID").fill(client.clientId);
  await page.getByLabel("Client Secret").fill(client.clientSecret);
  await page.getByRole("button", { name: "Test and save" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();

  await test.step("a stranger can't take over, even when starting the login directly", async () => {
    await stranger.goto("/setup");
    await expect(stranger.getByRole("button", { name: "Sign in with Google" })).toHaveCount(0);
    await stranger.getByLabel("Client Secret").fill("a-wrong-guess-1234567890");
    await stranger.getByRole("button", { name: "Continue here" }).click();
    await expect(stranger.getByText("This is not the Client Secret")).toBeVisible();
    const { csrfToken } = await (await stranger.request.get("/api/auth/csrf")).json();
    const started = await stranger.request.post("/api/auth/signin/google", {
      form: { csrfToken, callbackUrl: "/continue", json: "true" },
    });
    const google = new URL((await started.json()).url);
    const code = Buffer.from(JSON.stringify(people.stranger)).toString("base64url");
    await stranger.goto(`/api/auth/callback/google?code=${code}&state=${google.searchParams.get("state")}`);
    await expect(stranger.getByText("The app is not ready yet.")).toBeVisible();
  });

  await signIn(page, people.owner, "/setup");
  await expect(page).toHaveURL("/setup");
  await expect(page.getByText("You are the super admin: owner@example.test")).toBeVisible();

  await test.step("others see only a locked page", async () => {
    await signIn(stranger, people.stranger, "/setup");
    await expect(stranger).toHaveURL("/register");
    await stranger.goto("/setup");
    await expect(stranger.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  await page.getByRole("button", { name: "Show my recovery code" }).click();
  await expect(page.getByTestId("recovery-code")).toHaveText(/^(\w{5}-){4}\w{5}$/);
  await page.getByLabel("I have saved the recovery code").check();
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL("/admin");

  await page.goto("/setup");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
