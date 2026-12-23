import { expect, test } from "@playwright/test";
import { client, people, RECOVERY_CODE } from "../support/invented";
import { signIn } from "./sign-in";

test("the super admin repairs Google login after a database password change", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toHaveCount(0);
  await page.getByRole("link", { name: "Repair Google login" }).click();

  const repair = async (code: string) => {
    await page.getByLabel("Recovery code").fill(code);
    await page.getByLabel("Client ID").fill(client.clientId);
    await page.getByLabel("Client Secret").fill(client.clientSecret);
    await page.getByRole("button", { name: "Repair Google login" }).click();
  };
  await repair("WRONG-WRONG-WRONG-WRONG-WRONG");
  await expect(page.getByText("This recovery code is not correct.")).toBeVisible();
  await repair(RECOVERY_CODE.toLowerCase());
  await expect(page.getByTestId("recovery-code")).toHaveText(/^(\w{5}-){4}\w{5}$/);
  await expect(page.getByTestId("recovery-code")).not.toHaveText(RECOVERY_CODE);

  await signIn(page, people.owner);
  await expect(page).toHaveURL("/admin");
  await page.goto("/recover");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
