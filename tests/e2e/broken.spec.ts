import { expect, test } from "@playwright/test";

test("the home page explains the problem and hides technical details", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain("127.0.0.1");
  expect(html).not.toContain("nobody");
});

test("the setup page reports that the database did not answer", async ({ page }) => {
  await page.goto("/setup");
  await expect(page.getByText("The database did not answer.")).toBeVisible();
});
