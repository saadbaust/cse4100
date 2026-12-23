import { expect, test } from "@playwright/test";

for (const path of ["/", "/setup", "/admin"]) {
  test(`${path} does not open on a preview copy`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "This is a preview copy" })).toBeVisible();
  });
}
