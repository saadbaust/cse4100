import { expect, test } from "@playwright/test";

for (const path of ["/", "/setup", "/admin", "/team"]) {
  test(`${path} explains how to connect the database`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Connect the database" })).toBeVisible();
    await expect(page.getByText("Redeploy")).toBeVisible();
  });
}
